import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import solc from 'solc';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function findImports(importPath) {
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
}

export async function compileLaunchpadContracts() {
  const tokenSrc = await fs.readFile(path.join(ROOT, 'contracts', 'TokenVaultToken.sol'), 'utf8');
  const curveSrc = await fs.readFile(
    path.join(ROOT, 'contracts', 'TokenVaultBondingCurve.sol'),
    'utf8'
  );
  const factorySrc = await fs.readFile(path.join(ROOT, 'contracts', 'TokenVaultFactory.sol'), 'utf8');

  const input = {
    language: 'Solidity',
    sources: {
      'TokenVaultToken.sol': { content: tokenSrc },
      'TokenVaultBondingCurve.sol': { content: curveSrc },
      'TokenVaultFactory.sol': { content: factorySrc },
    },
    settings: {
      viaIR: true,
      optimizer: { enabled: true, runs: 200 },
      outputSelection: {
        '*': {
          '*': ['abi', 'evm.bytecode.object'],
        },
      },
    },
  };

  const output = JSON.parse(solc.compile(JSON.stringify(input), { import: findImports }));
  const errors = (output.errors || []).filter((e) => e.severity === 'error');
  if (errors.length > 0) {
    throw new Error(errors.map((e) => e.formattedMessage).join('\n'));
  }

  const tokenOut = output.contracts['TokenVaultToken.sol']?.TokenVaultToken;
  const curveOut = output.contracts['TokenVaultBondingCurve.sol']?.TokenVaultBondingCurve;
  const factoryOut = output.contracts['TokenVaultFactory.sol']?.TokenVaultFactory;

  const artifactsDir = path.join(ROOT, 'contracts', 'artifacts');
  await fs.mkdir(artifactsDir, { recursive: true });

  const makeArtifact = (name, out) => ({
    contractName: name,
    solcVersion: solc.version(),
    abi: out.abi,
    bytecode: '0x' + out.evm.bytecode.object,
  });

  const tokenArtifact = makeArtifact('TokenVaultToken', tokenOut);
  const curveArtifact = makeArtifact('TokenVaultBondingCurve', curveOut);
  const factoryArtifact = makeArtifact('TokenVaultFactory', factoryOut);

  await fs.writeFile(
    path.join(artifactsDir, 'TokenVaultToken.json'),
    JSON.stringify(tokenArtifact, null, 2),
    'utf8'
  );
  await fs.writeFile(
    path.join(artifactsDir, 'TokenVaultBondingCurve.json'),
    JSON.stringify(curveArtifact, null, 2),
    'utf8'
  );
  await fs.writeFile(
    path.join(artifactsDir, 'TokenVaultFactory.json'),
    JSON.stringify(factoryArtifact, null, 2),
    'utf8'
  );

  await fs.writeFile(
    path.join(ROOT, 'static', 'frontend', 'src', 'lib', 'launchpadArtifacts.json'),
    JSON.stringify({
      token: { abi: tokenArtifact.abi, bytecode: tokenArtifact.bytecode },
      curve: { abi: curveArtifact.abi, bytecode: curveArtifact.bytecode },
      factory: { abi: factoryArtifact.abi, bytecode: factoryArtifact.bytecode },
    }),
    'utf8'
  );

  return { tokenArtifact, curveArtifact, factoryArtifact };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  compileLaunchpadContracts()
    .then(({ tokenArtifact, curveArtifact, factoryArtifact }) => {
      console.log('Compiled Launchpad contracts cleanly:', {
        tokenBytes: tokenArtifact.bytecode.length,
        curveBytes: curveArtifact.bytecode.length,
        factoryBytes: factoryArtifact.bytecode.length,
      });
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
