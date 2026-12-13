import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import solc from 'solc';
import { ethers } from 'ethers';
import dotenv from 'dotenv';
import { findLockerChain, getLockerChains } from '../shared/locker/chains.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(ROOT, '.env') });

function createImportResolver() {
  return function findImports(importPath) {
    const candidates = [
      path.join(ROOT, 'contracts', importPath),
      path.join(ROOT, 'node_modules', importPath),
    ];
    for (const candidate of candidates) {
      if (fsSync.existsSync(candidate)) {
        return { contents: fsSync.readFileSync(candidate, 'utf8') };
      }
    }
    return { error: `File not found: ${importPath}` };
  };
}

export async function compileLockerContracts() {
  const lockerSrc = await fs.readFile(path.join(ROOT, 'contracts', 'TokenVaultLocker.sol'), 'utf8');
  const mockSrc = await fs.readFile(path.join(ROOT, 'contracts', 'MockERC20.sol'), 'utf8');

  const input = {
    language: 'Solidity',
    sources: {
      'TokenVaultLocker.sol': { content: lockerSrc },
      'MockERC20.sol': { content: mockSrc },
    },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      outputSelection: {
        '*': {
          '*': ['abi', 'evm.bytecode.object'],
        },
      },
    },
  };

  const output = JSON.parse(
    solc.compile(JSON.stringify(input), { import: createImportResolver() })
  );

  const errors = (output.errors || []).filter((e) => e.severity === 'error');
  if (errors.length > 0) {
    throw new Error(errors.map((e) => e.formattedMessage).join('\n'));
  }

  const lockerOut = output.contracts['TokenVaultLocker.sol']?.TokenVaultLocker;
  const mockOut = output.contracts['MockERC20.sol']?.MockERC20;
  if (!lockerOut?.evm?.bytecode?.object) {
    throw new Error('TokenVaultLocker bytecode missing from solc output.');
  }

  const artifactsDir = path.join(ROOT, 'contracts', 'artifacts');
  await fs.mkdir(artifactsDir, { recursive: true });

  const lockerArtifact = {
    contractName: 'TokenVaultLocker',
    solcVersion: solc.version(),
    abi: lockerOut.abi,
    bytecode: '0x' + lockerOut.evm.bytecode.object,
  };
  const mockArtifact = {
    contractName: 'MockERC20',
    solcVersion: solc.version(),
    abi: mockOut.abi,
    bytecode: '0x' + mockOut.evm.bytecode.object,
  };

  await fs.writeFile(
    path.join(artifactsDir, 'TokenVaultLocker.json'),
    JSON.stringify(lockerArtifact, null, 2),
    'utf8'
  );
  await fs.writeFile(
    path.join(artifactsDir, 'MockERC20.json'),
    JSON.stringify(mockArtifact, null, 2),
    'utf8'
  );
  // Also write compact frontend artifact for 1-click MetaMask deployment
  await fs.writeFile(
    path.join(ROOT, 'static', 'frontend', 'src', 'lib', 'lockerArtifact.json'),
    JSON.stringify({ abi: lockerArtifact.abi, bytecode: lockerArtifact.bytecode }),
    'utf8'
  );

  return { lockerArtifact, mockArtifact };
}

export async function upsertEnvVar(key, value) {
  const envPath = path.join(ROOT, '.env');
  let raw = '';
  try {
    raw = await fs.readFile(envPath, 'utf8');
  } catch {
    raw = '';
  }
  const lines = raw.split(/\r?\n/);
  let found = false;
  const updated = lines.map((line) => {
    if (line.startsWith(`${key}=`)) {
      found = true;
      return `${key}=${value}`;
    }
    return line;
  });
  if (!found) {
    if (updated.length > 0 && updated[updated.length - 1] !== '') {
      updated.push('');
    }
    updated.push(`${key}=${value}`);
  }
  await fs.writeFile(envPath, updated.join('\n'), 'utf8');
  process.env[key] = value;
}

async function deployToChain(chain, lockerArtifact, mockArtifact, privateKey, withMockToken) {
  let provider = null;
  let lastErr = null;
  for (const rpcUrl of chain.rpcUrls) {
    try {
      const p = new ethers.JsonRpcProvider(rpcUrl, chain.chainIdNum);
      await p.getBlockNumber();
      provider = p;
      break;
    } catch (err) {
      lastErr = err;
    }
  }
  if (!provider) {
    throw new Error(`All RPCs failed for ${chain.name}: ${lastErr?.message}`);
  }

  const wallet = new ethers.Wallet(privateKey, provider);
  const balance = await provider.getBalance(wallet.address);
  console.log(`\n[${chain.name}] Deployer: ${wallet.address}`);
  console.log(`[${chain.name}] Balance: ${ethers.formatEther(balance)} native gas`);
  if (balance === 0n) {
    throw new Error(`Zero gas balance on ${chain.name} for ${wallet.address}. Fund this address first.`);
  }

  const factory = new ethers.ContractFactory(lockerArtifact.abi, lockerArtifact.bytecode, wallet);
  console.log(`[${chain.name}] Deploying TokenVaultLocker...`);
  const contract = await factory.deploy();
  await contract.waitForDeployment();
  const deployedAddress = await contract.getAddress();
  const txHash = contract.deploymentTransaction()?.hash;
  console.log(`[${chain.name}] TokenVaultLocker deployed at: ${deployedAddress}`);
  console.log(`[${chain.name}] Tx: ${chain.explorerTxUrl}${txHash}`);

  await upsertEnvVar(chain.contractEnvKey, deployedAddress);
  console.log(`[${chain.name}] Saved ${chain.contractEnvKey}=${deployedAddress} to .env`);

  if (withMockToken && chain.isTestnet) {
    const mockFactory = new ethers.ContractFactory(mockArtifact.abi, mockArtifact.bytecode, wallet);
    console.log(`[${chain.name}] Deploying MockERC20 test token...`);
    const mock = await mockFactory.deploy('TokenVault Test Token', 'TVTT', ethers.parseUnits('1000000', 18));
    await mock.waitForDeployment();
    const mockAddr = await mock.getAddress();
    console.log(`[${chain.name}] MockERC20 deployed at: ${mockAddr}`);
  }

  return deployedAddress;
}

async function main() {
  const args = process.argv.slice(2);
  const compileOnly = args.includes('--compile-only');
  const allTestnets = args.includes('--all-testnets');
  const withMock = args.includes('--with-mock-token');
  const chainFlagIdx = args.indexOf('--chain');
  const chainArg = chainFlagIdx !== -1 ? args[chainFlagIdx + 1] : null;

  console.log('Compiling TokenVaultLocker.sol + MockERC20.sol...');
  const { lockerArtifact, mockArtifact } = await compileLockerContracts();
  console.log(`Compiled cleanly (solc ${lockerArtifact.solcVersion}). Artifacts written to contracts/artifacts/`);

  if (compileOnly) return;

  const privateKey = process.env.DEPLOYER_PRIVATE_KEY;
  if (!privateKey) {
    console.error(
      '\nMissing DEPLOYER_PRIVATE_KEY in .env.\n' +
        'For testnets, add DEPLOYER_PRIVATE_KEY=0x... to .env (or deploy directly in the UI with MetaMask).'
    );
    process.exit(1);
  }

  let targetChains = [];
  if (allTestnets) {
    targetChains = getLockerChains().filter((c) => c.family === 'evm' && c.isTestnet);
  } else if (chainArg) {
    const c = findLockerChain(chainArg);
    if (!c || c.family !== 'evm') {
      throw new Error(`Unsupported or non-EVM chain: ${chainArg}`);
    }
    targetChains = [c];
  } else {
    throw new Error('Specify --compile-only, --chain <chainId>, or --all-testnets');
  }

  for (const chain of targetChains) {
    await deployToChain(chain, lockerArtifact, mockArtifact, privateKey, withMock);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
