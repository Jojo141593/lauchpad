// SPDX-License-Identifier: Apache-2.0
//! Virtual-reserve bonding curve used by the Anchor program.
//!
//! Quote amounts are lamports on Solana. Token amounts use 6 decimals.
//! This crate does not CPI Raydium. `graduate` returns the reserves a
//! Raydium CPMM migration must deposit, and marks the LP as burned.
//! Mainnet is not a supported cluster here.

use std::fmt;

pub const FEE_BPS: u128 = 100;
pub const BPS: u128 = 10_000;
pub const PROTOCOL_FEE_SHARE_BPS: u128 = 7_000;
pub const WHOLE_CURVE_TOKENS: u128 = 800_000_000;
pub const TOKEN_DECIMALS: u32 = 6;
pub const SOL_GRADUATION_LAMPORTS: u128 = 1_000_000_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase {
    Trading,
    Locked,
    Graduated,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Dex {
    Raydium,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum CurveError {
    NotTrading,
    NotLocked,
    BadAmount,
    InsufficientLiquidity,
    Cap,
    NothingToClaim,
    NotFeeRecipient,
    BadName,
    BadSymbol,
    AlreadyGraduated,
}

impl fmt::Display for CurveError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{self:?}")
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FeeSplit {
    pub net: u128,
    pub fee: u128,
    pub protocol_fee: u128,
    pub creator_fee: u128,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct BuyReceipt {
    pub tokens_out: u128,
    pub gross_used: u128,
    pub refund: u128,
    pub net: u128,
    pub protocol_fee: u128,
    pub creator_fee: u128,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SellReceipt {
    pub gross_quote: u128,
    pub net: u128,
    pub protocol_fee: u128,
    pub creator_fee: u128,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Migration {
    pub dex: Dex,
    pub token_amount: u128,
    pub quote_amount: u128,
    pub lp_burned: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Curve {
    pub creator: u64,
    pub fee_recipient: u64,
    pub name: String,
    pub symbol: String,
    pub graduation_quote: u128,
    pub curve_supply: u128,
    pub lp_supply: u128,
    pub virtual_quote: u128,
    pub virtual_token: u128,
    pub real_quote: u128,
    pub real_token: u128,
    pub protocol_fees: u128,
    pub creator_fees: u128,
    pub cash: u128,
    pub phase: Phase,
    pub pool_token: u128,
    pub pool_quote: u128,
}

pub fn curve_supply_units() -> u128 {
    WHOLE_CURVE_TOKENS * 10u128.pow(TOKEN_DECIMALS)
}

pub fn split_fee(gross: u128) -> FeeSplit {
    let fee = gross * FEE_BPS / BPS;
    let protocol_fee = fee * PROTOCOL_FEE_SHARE_BPS / BPS;
    FeeSplit {
        net: gross - fee,
        fee,
        protocol_fee,
        creator_fee: fee - protocol_fee,
    }
}

pub fn tokens_out(virtual_quote: u128, virtual_token: u128, quote_in: u128) -> Result<u128, CurveError> {
    if quote_in == 0 {
        return Err(CurveError::BadAmount);
    }
    let k = virtual_quote
        .checked_mul(virtual_token)
        .ok_or(CurveError::InsufficientLiquidity)?;
    let new_virtual_token = k / virtual_quote.checked_add(quote_in).ok_or(CurveError::InsufficientLiquidity)?;
    virtual_token.checked_sub(new_virtual_token).filter(|out| *out > 0).ok_or(CurveError::InsufficientLiquidity)
}

pub fn quote_out(virtual_quote: u128, virtual_token: u128, tokens_in: u128) -> Result<u128, CurveError> {
    if tokens_in == 0 {
        return Err(CurveError::BadAmount);
    }
    let k = virtual_quote
        .checked_mul(virtual_token)
        .ok_or(CurveError::InsufficientLiquidity)?;
    let new_virtual_quote = k / virtual_token.checked_add(tokens_in).ok_or(CurveError::InsufficientLiquidity)?;
    virtual_quote.checked_sub(new_virtual_quote).filter(|out| *out > 0).ok_or(CurveError::InsufficientLiquidity)
}

pub fn max_quote_in(virtual_quote: u128, virtual_token: u128, real_token: u128) -> Result<u128, CurveError> {
    let denominator = virtual_token.checked_sub(real_token).ok_or(CurveError::InsufficientLiquidity)?;
    if denominator == 0 {
        return Err(CurveError::InsufficientLiquidity);
    }
    Ok(real_token * virtual_quote / denominator)
}

pub fn cap_gross(gross: u128, max_net: u128) -> Result<(u128, FeeSplit), CurveError> {
    let mut gross_used = gross;
    let mut parts = split_fee(gross);
    if parts.net > max_net {
        gross_used = max_net * BPS / (BPS - FEE_BPS);
        parts = split_fee(gross_used);
        if parts.net > max_net {
            gross_used = gross_used.checked_sub(1).ok_or(CurveError::Cap)?;
            parts = split_fee(gross_used);
        }
        if parts.net > max_net {
            return Err(CurveError::Cap);
        }
    }
    if gross_used > gross {
        return Err(CurveError::Cap);
    }
    Ok((gross_used, parts))
}

impl Curve {
    pub fn create(
        creator: u64,
        fee_recipient: u64,
        name: &str,
        symbol: &str,
        graduation_quote: u128,
    ) -> Result<Self, CurveError> {
        if name.is_empty() || name.len() > 32 {
            return Err(CurveError::BadName);
        }
        if symbol.is_empty() || symbol.len() > 8 || !symbol.chars().all(|ch| ch.is_ascii_alphanumeric()) {
            return Err(CurveError::BadSymbol);
        }
        if graduation_quote == 0 {
            return Err(CurveError::BadAmount);
        }
        let curve_supply = curve_supply_units();
        let lp_supply = curve_supply / 2;
        Ok(Self {
            creator,
            fee_recipient,
            name: name.to_string(),
            symbol: symbol.to_string(),
            graduation_quote,
            curve_supply,
            lp_supply,
            virtual_quote: graduation_quote,
            virtual_token: curve_supply * 2,
            real_quote: 0,
            real_token: curve_supply,
            protocol_fees: 0,
            creator_fees: 0,
            cash: 0,
            phase: Phase::Trading,
            pool_token: 0,
            pool_quote: 0,
        })
    }

    pub fn reserved_quote(&self) -> u128 {
        self.real_quote + self.protocol_fees + self.creator_fees
    }

    pub fn buy(&mut self, gross: u128) -> Result<BuyReceipt, CurveError> {
        if self.phase != Phase::Trading {
            return Err(CurveError::NotTrading);
        }
        if gross == 0 {
            return Err(CurveError::BadAmount);
        }
        let max_net = max_quote_in(self.virtual_quote, self.virtual_token, self.real_token)?;
        let (gross_used, parts) = cap_gross(gross, max_net)?;
        if parts.net == 0 {
            return Err(CurveError::BadAmount);
        }
        let bought = tokens_out(self.virtual_quote, self.virtual_token, parts.net)?;
        if bought > self.real_token {
            return Err(CurveError::InsufficientLiquidity);
        }
        self.virtual_quote += parts.net;
        self.virtual_token -= bought;
        self.real_quote += parts.net;
        self.real_token -= bought;
        self.protocol_fees += parts.protocol_fee;
        self.creator_fees += parts.creator_fee;
        self.cash += gross_used;
        if self.real_quote >= self.graduation_quote || self.real_token == 0 {
            self.phase = Phase::Locked;
        }
        Ok(BuyReceipt {
            tokens_out: bought,
            gross_used,
            refund: gross - gross_used,
            net: parts.net,
            protocol_fee: parts.protocol_fee,
            creator_fee: parts.creator_fee,
        })
    }

    pub fn sell(&mut self, tokens_in: u128) -> Result<SellReceipt, CurveError> {
        if self.phase != Phase::Trading {
            return Err(CurveError::NotTrading);
        }
        if tokens_in == 0 {
            return Err(CurveError::BadAmount);
        }
        let outstanding = self.curve_supply - self.real_token;
        if tokens_in > outstanding {
            return Err(CurveError::InsufficientLiquidity);
        }
        let gross = quote_out(self.virtual_quote, self.virtual_token, tokens_in)?;
        if gross > self.real_quote {
            return Err(CurveError::InsufficientLiquidity);
        }
        let parts = split_fee(gross);
        self.virtual_quote -= gross;
        self.virtual_token += tokens_in;
        self.real_quote -= gross;
        self.real_token += tokens_in;
        self.protocol_fees += parts.protocol_fee;
        self.creator_fees += parts.creator_fee;
        self.cash -= parts.net;
        Ok(SellReceipt {
            gross_quote: gross,
            net: parts.net,
            protocol_fee: parts.protocol_fee,
            creator_fee: parts.creator_fee,
        })
    }

    pub fn graduate(&mut self) -> Result<Migration, CurveError> {
        if self.phase == Phase::Graduated {
            return Err(CurveError::AlreadyGraduated);
        }
        if self.phase != Phase::Locked {
            return Err(CurveError::NotLocked);
        }
        let quote_amount = self.real_quote;
        let token_amount = self.real_token + self.lp_supply;
        self.cash -= quote_amount;
        self.real_quote = 0;
        self.real_token = 0;
        self.pool_quote = quote_amount;
        self.pool_token = token_amount;
        self.phase = Phase::Graduated;
        Ok(Migration {
            dex: Dex::Raydium,
            token_amount,
            quote_amount,
            lp_burned: true,
        })
    }

    pub fn claim_creator(&mut self, caller: u64) -> Result<u128, CurveError> {
        if caller != self.creator {
            return Err(CurveError::NotFeeRecipient);
        }
        let amount = self.creator_fees;
        if amount == 0 {
            return Err(CurveError::NothingToClaim);
        }
        self.creator_fees = 0;
        self.cash -= amount;
        Ok(amount)
    }

    pub fn claim_protocol(&mut self, caller: u64) -> Result<u128, CurveError> {
        if caller != self.fee_recipient {
            return Err(CurveError::NotFeeRecipient);
        }
        let amount = self.protocol_fees;
        if amount == 0 {
            return Err(CurveError::NothingToClaim);
        }
        self.protocol_fees = 0;
        self.cash -= amount;
        Ok(amount)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn market() -> Curve {
        Curve::create(1, 2, "Lily", "LILY", SOL_GRADUATION_LAMPORTS).unwrap()
    }

    #[test]
    fn shared_buy_vector_and_price_impact() {
        let mut curve = market();
        let first = curve.buy(100_000_000).unwrap();
        assert_eq!(first.tokens_out, 144_131_028_207_462);
        assert_eq!(first.protocol_fee, 700_000);
        assert_eq!(first.creator_fee, 300_000);
        assert_eq!(first.net + first.protocol_fee + first.creator_fee, 100_000_000);
        let second = curve.buy(100_000_000).unwrap();
        assert!(second.tokens_out < first.tokens_out);
        assert_eq!(second.tokens_out, 120_309_706_350_135);
        assert_eq!(curve.cash, curve.reserved_quote());
    }

    #[test]
    fn sell_half_then_claims_preserve_cash() {
        let mut curve = market();
        let bought = curve.buy(100_000_000).unwrap();
        let sold = curve.sell(bought.tokens_out / 2).unwrap();
        assert_eq!(sold.gross_quote, 51_834_684);
        assert_eq!(sold.net, 51_316_338);
        assert_eq!(sold.protocol_fee, 362_842);
        assert_eq!(sold.creator_fee, 155_504);
        assert_eq!(curve.cash, curve.reserved_quote());
        let creator = curve.claim_creator(1).unwrap();
        let protocol = curve.claim_protocol(2).unwrap();
        assert_eq!(creator, 300_000 + 155_504);
        assert_eq!(protocol, 700_000 + 362_842);
        assert_eq!(curve.cash, curve.reserved_quote());
        assert_eq!(curve.claim_creator(1), Err(CurveError::NothingToClaim));
        assert_eq!(curve.claim_protocol(9), Err(CurveError::NotFeeRecipient));
    }

    #[test]
    fn oversized_buy_locks_and_graduation_burns_raydium_lp() {
        let mut curve = market();
        let bought = curve.buy(5_000_000_000).unwrap();
        assert_eq!(bought.tokens_out, curve_supply_units());
        assert_eq!(bought.refund, 5_000_000_000 - 1_010_101_010);
        assert_eq!(curve.phase, Phase::Locked);
        assert_eq!(curve.buy(1), Err(CurveError::NotTrading));
        assert_eq!(curve.sell(1), Err(CurveError::NotTrading));
        let migration = curve.graduate().unwrap();
        assert_eq!(migration.dex, Dex::Raydium);
        assert!(migration.lp_burned);
        assert_eq!(migration.quote_amount, SOL_GRADUATION_LAMPORTS);
        assert_eq!(migration.token_amount, curve_supply_units() / 2);
        assert_eq!(curve.phase, Phase::Graduated);
        assert_eq!(curve.graduate(), Err(CurveError::AlreadyGraduated));
        assert_eq!(curve.cash, curve.reserved_quote());
    }

    #[test]
    fn graduate_before_threshold_is_refused() {
        let mut curve = market();
        curve.buy(100_000_000).unwrap();
        assert_eq!(curve.graduate(), Err(CurveError::NotLocked));
    }

    #[test]
    fn exact_graduation_quote_drains_the_curve() {
        let curve = market();
        let out = tokens_out(curve.virtual_quote, curve.virtual_token, curve.graduation_quote).unwrap();
        assert_eq!(out, curve.curve_supply);
    }

    #[test]
    fn rejects_blank_names_and_mainnet_is_not_a_constructor_argument() {
        assert_eq!(Curve::create(1, 2, "", "LILY", SOL_GRADUATION_LAMPORTS).unwrap_err(), CurveError::BadName);
        assert_eq!(Curve::create(1, 2, "Lily", "", SOL_GRADUATION_LAMPORTS).unwrap_err(), CurveError::BadSymbol);
        assert_eq!(SOL_GRADUATION_LAMPORTS, 1_000_000_000);
    }
}
