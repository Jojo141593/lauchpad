// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

/// @notice BSC testnet is chain id 97. Mainnet 56 and every other chain are refused.
library DeployGuard {
    error MainnetRefused(uint256 chainId);

    function assertTestnet(uint256 chainId) external pure {
        if (chainId != 97) revert MainnetRefused(chainId);
    }
}
