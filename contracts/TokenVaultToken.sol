// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/**
 * @title TokenVaultToken
 * @notice Fixed-supply, transparent ERC-20 token deployed by TokenVault Launchpad.
 *         Zero hidden owner minting, zero blacklisting, zero transfer taxes.
 */
contract TokenVaultToken is ERC20 {
    uint8 private immutable _customDecimals;
    address public immutable creator;
    string public description;
    string public logoUri;

    constructor(
        string memory name_,
        string memory symbol_,
        uint8 decimals_,
        uint256 totalSupplyRaw_,
        address recipient_,
        address creator_,
        string memory description_,
        string memory logoUri_
    ) ERC20(name_, symbol_) {
        require(recipient_ != address(0), "Invalid recipient");
        require(totalSupplyRaw_ > 0, "Supply must be > 0");
        _customDecimals = decimals_;
        creator = creator_;
        description = description_;
        logoUri = logoUri_;
        _mint(recipient_, totalSupplyRaw_);
    }

    function decimals() public view override returns (uint8) {
        return _customDecimals;
    }
}
