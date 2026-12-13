// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title TokenVaultLocker
 * @notice Non-custodial, immutable ERC-20 token locker supporting time-based locks
 *         and genuine irreversible permanent locks.
 *         - No admin override, no emergency withdrawal, no upgradeability.
 *         - Permanent locks have no withdrawal path whatsoever.
 */
contract TokenVaultLocker is ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct LockRecord {
        uint256 id;
        address token;
        address owner;
        uint256 amount;
        uint256 createdAt;
        uint256 unlockTime;
        bool isPermanent;
        bool withdrawn;
    }

    uint256 public nextLockId = 1;
    mapping(uint256 => LockRecord) public locks;
    mapping(address => uint256[]) private _ownerLocks;
    mapping(address => uint256[]) private _tokenLocks;
    mapping(address => uint256) public totalLockedByToken;

    event TokensLocked(
        uint256 indexed lockId,
        address indexed token,
        address indexed owner,
        uint256 amount,
        uint256 unlockTime,
        bool isPermanent
    );

    event TokensUnlocked(
        uint256 indexed lockId,
        address indexed token,
        address indexed owner,
        uint256 amount
    );

    error ZeroAddress();
    error ZeroAmount();
    error UnlockTimeInPast();
    error LockNotFound();
    error Unauthorized();
    error PermanentLockCannotWithdraw();
    error LockStillActive(uint256 unlockTime, uint256 currentTime);
    error AlreadyWithdrawn();

    /**
     * @notice Lock ERC-20 tokens until a specific future Unix timestamp.
     */
    function lockTokens(
        address token,
        uint256 amount,
        uint256 unlockTime
    ) external nonReentrant returns (uint256 lockId) {
        if (token == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        if (unlockTime <= block.timestamp) revert UnlockTimeInPast();

        uint256 beforeBal = IERC20(token).balanceOf(address(this));
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        uint256 received = IERC20(token).balanceOf(address(this)) - beforeBal;
        if (received == 0) revert ZeroAmount();

        lockId = nextLockId++;
        locks[lockId] = LockRecord({
            id: lockId,
            token: token,
            owner: msg.sender,
            amount: received,
            createdAt: block.timestamp,
            unlockTime: unlockTime,
            isPermanent: false,
            withdrawn: false
        });

        _ownerLocks[msg.sender].push(lockId);
        _tokenLocks[token].push(lockId);
        totalLockedByToken[token] += received;

        emit TokensLocked(lockId, token, msg.sender, received, unlockTime, false);
    }

    /**
     * @notice Permanently lock ERC-20 tokens. There is NO withdrawal function,
     *         NO admin override, and NO unlock path for permanent locks.
     */
    function lockTokensPermanent(
        address token,
        uint256 amount
    ) external nonReentrant returns (uint256 lockId) {
        if (token == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();

        uint256 beforeBal = IERC20(token).balanceOf(address(this));
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        uint256 received = IERC20(token).balanceOf(address(this)) - beforeBal;
        if (received == 0) revert ZeroAmount();

        lockId = nextLockId++;
        locks[lockId] = LockRecord({
            id: lockId,
            token: token,
            owner: msg.sender,
            amount: received,
            createdAt: block.timestamp,
            unlockTime: 0,
            isPermanent: true,
            withdrawn: false
        });

        _ownerLocks[msg.sender].push(lockId);
        _tokenLocks[token].push(lockId);
        totalLockedByToken[token] += received;

        emit TokensLocked(lockId, token, msg.sender, received, 0, true);
    }

    /**
     * @notice Withdraw tokens from a time-based lock after its unlockTime has passed.
     *         Permanent locks always revert with PermanentLockCannotWithdraw().
     */
    function withdraw(uint256 lockId) external nonReentrant {
        LockRecord storage rec = locks[lockId];
        if (rec.id == 0) revert LockNotFound();
        if (rec.owner != msg.sender) revert Unauthorized();
        if (rec.isPermanent) revert PermanentLockCannotWithdraw();
        if (rec.withdrawn) revert AlreadyWithdrawn();
        if (block.timestamp < rec.unlockTime) {
            revert LockStillActive(rec.unlockTime, block.timestamp);
        }

        uint256 amount = rec.amount;
        rec.withdrawn = true;
        totalLockedByToken[rec.token] -= amount;

        IERC20(rec.token).safeTransfer(msg.sender, amount);

        emit TokensUnlocked(lockId, rec.token, msg.sender, amount);
    }

    function getOwnerLockIds(address owner) external view returns (uint256[] memory) {
        return _ownerLocks[owner];
    }

    function getTokenLockIds(address token) external view returns (uint256[] memory) {
        return _tokenLocks[token];
    }
}
