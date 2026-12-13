// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./TokenVaultToken.sol";
import "./TokenVaultBondingCurve.sol";

/**
 * @title TokenVaultFactory
 * @notice Multi-chain EVM token & bonding-curve launchpad factory.
 */
contract TokenVaultFactory {
    event TokenLaunched(
        address indexed token,
        address indexed curve,
        address indexed creator,
        string name,
        string symbol,
        uint8 decimals,
        uint256 totalSupplyRaw,
        bool hasCurve
    );

    function launchToken(
        string calldata name_,
        string calldata symbol_,
        uint8 decimals_,
        uint256 totalSupplyRaw_,
        string calldata description_,
        string calldata logoUri_,
        bool withBondingCurve,
        uint256 virtualNativeReserve_,
        uint256 graduationTarget_
    ) external returns (address tokenAddr, address curveAddr) {
        if (!withBondingCurve) {
            TokenVaultToken token = new TokenVaultToken(
                name_,
                symbol_,
                decimals_,
                totalSupplyRaw_,
                msg.sender,
                msg.sender,
                description_,
                logoUri_
            );
            tokenAddr = address(token);
            emit TokenLaunched(
                tokenAddr,
                address(0),
                msg.sender,
                name_,
                symbol_,
                decimals_,
                totalSupplyRaw_,
                false
            );
            return (tokenAddr, address(0));
        }

        // Deploy token directly to this factory first, then transfer to curve
        TokenVaultToken token = new TokenVaultToken(
            name_,
            symbol_,
            decimals_,
            totalSupplyRaw_,
            address(this),
            msg.sender,
            description_,
            logoUri_
        );
        tokenAddr = address(token);

        TokenVaultBondingCurve curve = new TokenVaultBondingCurve(
            tokenAddr,
            msg.sender,
            msg.sender,
            virtualNativeReserve_,
            totalSupplyRaw_,
            graduationTarget_
        );
        curveAddr = address(curve);

        require(token.transfer(curveAddr, totalSupplyRaw_), "Transfer to curve failed");

        emit TokenLaunched(
            tokenAddr,
            curveAddr,
            msg.sender,
            name_,
            symbol_,
            decimals_,
            totalSupplyRaw_,
            true
        );
    }
}
