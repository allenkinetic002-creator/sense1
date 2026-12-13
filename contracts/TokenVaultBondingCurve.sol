// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title TokenVaultBondingCurve
 * @notice Constant-product (x * y = k) virtual-reserve bonding curve for fair token launches.
 */
contract TokenVaultBondingCurve is ReentrancyGuard {
    using SafeERC20 for IERC20;

    IERC20 public immutable token;
    address public immutable creator;
    address public immutable feeRecipient;

    uint256 public virtualNativeReserve;
    uint256 public virtualTokenReserve;
    uint256 public realNativeReserve;
    uint256 public realTokenReserve;
    uint256 public immutable graduationTarget;
    uint256 public constant FEE_BPS = 100; // 1.00%
    bool public graduated;

    event Trade(
        address indexed trader,
        bool indexed isBuy,
        uint256 nativeAmount,
        uint256 tokenAmount,
        uint256 feeAmount,
        uint256 virtualNativeAfter,
        uint256 virtualTokenAfter
    );
    event CurveGraduated(address indexed token, uint256 nativeRaised, uint256 remainingTokens);

    constructor(
        address token_,
        address creator_,
        address feeRecipient_,
        uint256 virtualNativeReserve_,
        uint256 realTokenReserve_,
        uint256 graduationTarget_
    ) {
        require(token_ != address(0), "Invalid token");
        require(virtualNativeReserve_ > 0 && realTokenReserve_ > 0, "Invalid reserves");
        token = IERC20(token_);
        creator = creator_;
        feeRecipient = feeRecipient_ == address(0) ? creator_ : feeRecipient_;
        virtualNativeReserve = virtualNativeReserve_;
        realTokenReserve = realTokenReserve_;
        virtualTokenReserve = realTokenReserve_;
        graduationTarget = graduationTarget_;
    }

    function getBuyQuote(uint256 nativeIn) public view returns (uint256 tokensOut, uint256 fee) {
        require(nativeIn > 0, "Amount must be > 0");
        fee = (nativeIn * FEE_BPS) / 10000;
        uint256 netIn = nativeIn - fee;
        // x * y = k => tokensOut = y - k / (x + netIn) = (y * netIn) / (x + netIn)
        tokensOut = (virtualTokenReserve * netIn) / (virtualNativeReserve + netIn);
        if (tokensOut > realTokenReserve) {
            tokensOut = realTokenReserve;
        }
    }

    function getSellQuote(uint256 tokensIn) public view returns (uint256 nativeOut, uint256 fee) {
        require(tokensIn > 0, "Amount must be > 0");
        uint256 grossOut = (virtualNativeReserve * tokensIn) / (virtualTokenReserve + tokensIn);
        if (grossOut > realNativeReserve) {
            grossOut = realNativeReserve;
        }
        fee = (grossOut * FEE_BPS) / 10000;
        nativeOut = grossOut - fee;
    }

    function buy(uint256 minTokensOut) external payable nonReentrant {
        require(!graduated, "Curve graduated");
        (uint256 tokensOut, uint256 fee) = getBuyQuote(msg.value);
        require(tokensOut > 0 && tokensOut >= minTokensOut, "Slippage exceeded");

        uint256 netIn = msg.value - fee;
        virtualNativeReserve += netIn;
        realNativeReserve += netIn;
        virtualTokenReserve -= tokensOut;
        realTokenReserve -= tokensOut;

        if (fee > 0) {
            (bool feeOk, ) = feeRecipient.call{value: fee}("");
            require(feeOk, "Fee transfer failed");
        }

        token.safeTransfer(msg.sender, tokensOut);

        emit Trade(
            msg.sender,
            true,
            msg.value,
            tokensOut,
            fee,
            virtualNativeReserve,
            virtualTokenReserve
        );

        if (graduationTarget > 0 && realNativeReserve >= graduationTarget) {
            graduated = true;
            emit CurveGraduated(address(token), realNativeReserve, realTokenReserve);
        }
    }

    function sell(uint256 tokensIn, uint256 minNativeOut) external nonReentrant {
        require(!graduated, "Curve graduated");
        (uint256 nativeOut, uint256 fee) = getSellQuote(tokensIn);
        require(nativeOut > 0 && nativeOut >= minNativeOut, "Slippage exceeded");

        token.safeTransferFrom(msg.sender, address(this), tokensIn);

        uint256 grossOut = nativeOut + fee;
        virtualTokenReserve += tokensIn;
        realTokenReserve += tokensIn;
        virtualNativeReserve -= grossOut;
        realNativeReserve -= grossOut;

        if (fee > 0) {
            (bool feeOk, ) = feeRecipient.call{value: fee}("");
            require(feeOk, "Fee transfer failed");
        }

        (bool sent, ) = msg.sender.call{value: nativeOut}("");
        require(sent, "Native transfer failed");

        emit Trade(
            msg.sender,
            false,
            nativeOut,
            tokensIn,
            fee,
            virtualNativeReserve,
            virtualTokenReserve
        );
    }
}
