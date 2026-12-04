// SPDX-License-Identifier: Apache-2.0
//! Anchor entrypoint for devnet and localnet.
//!
//! Economics live in `launchpad-curve`, which is what `cargo test` runs.
//! This file is the account layout and instruction surface for `anchor build`.
//! The declared program id is a placeholder. Nothing in this repo deploys it,
//! and there is no mainnet program entry in Anchor.toml.
//!
//! Raydium CPMM CPI is intentionally not called. `graduate` records the
//! migration amounts and burns LP in the curve crate. Submitting those
//! reserves to Raydium on devnet is a follow-up, after the Solana toolchain
//! is available.

use anchor_lang::prelude::*;
use launchpad_curve::{Curve as CurveState, CurveError, SOL_GRADUATION_LAMPORTS};

declare_id!("Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS");

#[program]
pub mod launchpad {
    use super::*;

    pub fn create(ctx: Context<CreateCurve>, name: String, symbol: String) -> Result<()> {
        let mut state = CurveState::create(
            0,
            0,
            &name,
            &symbol,
            SOL_GRADUATION_LAMPORTS,
        )
        .map_err(map_error)?;
        state.creator = 0;
        let curve = &mut ctx.accounts.curve;
        curve.creator = ctx.accounts.creator.key();
        curve.fee_recipient = ctx.accounts.fee_recipient.key();
        curve.name = name;
        curve.symbol = symbol;
        curve.graduation_quote = state.graduation_quote;
        curve.curve_supply = state.curve_supply;
        curve.lp_supply = state.lp_supply;
        curve.virtual_quote = state.virtual_quote;
        curve.virtual_token = state.virtual_token;
        curve.real_quote = state.real_quote;
        curve.real_token = state.real_token;
        curve.phase = Phase::Trading as u8;
        curve.bump = ctx.bumps.curve;
        Ok(())
    }

    pub fn buy(ctx: Context<Trade>, gross_quote: u64) -> Result<()> {
        let mut state = ctx.accounts.curve.to_state()?;
        let receipt = state.buy(gross_quote as u128).map_err(map_error)?;
        ctx.accounts.curve.write_state(&state)?;
        emit!(TradeEvent {
            curve: ctx.accounts.curve.key(),
            buyer: ctx.accounts.trader.key(),
            quote: receipt.gross_used as u64,
            tokens: receipt.tokens_out as u64,
            buy: true,
        });
        Ok(())
    }

    pub fn sell(ctx: Context<Trade>, tokens_in: u64) -> Result<()> {
        let mut state = ctx.accounts.curve.to_state()?;
        let receipt = state.sell(tokens_in as u128).map_err(map_error)?;
        ctx.accounts.curve.write_state(&state)?;
        emit!(TradeEvent {
            curve: ctx.accounts.curve.key(),
            buyer: ctx.accounts.trader.key(),
            quote: receipt.net as u64,
            tokens: tokens_in,
            buy: false,
        });
        Ok(())
    }

    pub fn graduate(ctx: Context<Graduate>) -> Result<()> {
        let mut state = ctx.accounts.curve.to_state()?;
        let migration = state.graduate().map_err(map_error)?;
        require!(migration.lp_burned, LaunchError::LpNotBurned);
        require!(migration.dex == launchpad_curve::Dex::Raydium, LaunchError::WrongDex);
        ctx.accounts.curve.write_state(&state)?;
        emit!(Graduated {
            curve: ctx.accounts.curve.key(),
            quote_amount: migration.quote_amount as u64,
            token_amount: migration.token_amount as u64,
        });
        Ok(())
    }
}

fn map_error(error: CurveError) -> Error {
    match error {
        CurveError::NotTrading => error!(LaunchError::NotTrading),
        CurveError::NotLocked | CurveError::AlreadyGraduated => error!(LaunchError::BadPhase),
        CurveError::BadName => error!(LaunchError::BadName),
        CurveError::BadSymbol => error!(LaunchError::BadSymbol),
        _ => error!(LaunchError::CurveRejected),
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq)]
pub enum Phase {
    Trading,
    Locked,
    Graduated,
}

#[account]
pub struct CurveAccount {
    pub creator: Pubkey,
    pub fee_recipient: Pubkey,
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
    pub pool_token: u128,
    pub pool_quote: u128,
    pub phase: u8,
    pub bump: u8,
}

impl CurveAccount {
    pub const SPACE: usize = 8 + 32 + 32 + (4 + 32) + (4 + 8) + 16 * 12 + 1 + 1;

    fn to_state(&self) -> Result<CurveState> {
        Ok(CurveState {
            creator: 0,
            fee_recipient: 0,
            name: self.name.clone(),
            symbol: self.symbol.clone(),
            graduation_quote: self.graduation_quote,
            curve_supply: self.curve_supply,
            lp_supply: self.lp_supply,
            virtual_quote: self.virtual_quote,
            virtual_token: self.virtual_token,
            real_quote: self.real_quote,
            real_token: self.real_token,
            protocol_fees: self.protocol_fees,
            creator_fees: self.creator_fees,
            cash: self.cash,
            phase: match self.phase {
                0 => launchpad_curve::Phase::Trading,
                1 => launchpad_curve::Phase::Locked,
                2 => launchpad_curve::Phase::Graduated,
                _ => return err!(LaunchError::BadPhase),
            },
            pool_token: self.pool_token,
            pool_quote: self.pool_quote,
        })
    }

    fn write_state(&mut self, state: &CurveState) -> Result<()> {
        self.virtual_quote = state.virtual_quote;
        self.virtual_token = state.virtual_token;
        self.real_quote = state.real_quote;
        self.real_token = state.real_token;
        self.protocol_fees = state.protocol_fees;
        self.creator_fees = state.creator_fees;
        self.cash = state.cash;
        self.pool_token = state.pool_token;
        self.pool_quote = state.pool_quote;
        self.phase = match state.phase {
            launchpad_curve::Phase::Trading => 0,
            launchpad_curve::Phase::Locked => 1,
            launchpad_curve::Phase::Graduated => 2,
        };
        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(name: String, symbol: String)]
pub struct CreateCurve<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    /// CHECK: fee recipient is stored and does not sign creation.
    pub fee_recipient: UncheckedAccount<'info>,
    #[account(
        init,
        payer = creator,
        space = CurveAccount::SPACE,
        seeds = [b"curve", creator.key().as_ref(), symbol.as_bytes()],
        bump
    )]
    pub curve: Account<'info, CurveAccount>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Trade<'info> {
    pub trader: Signer<'info>,
    #[account(mut)]
    pub curve: Account<'info, CurveAccount>,
}

#[derive(Accounts)]
pub struct Graduate<'info> {
    pub payer: Signer<'info>,
    #[account(mut)]
    pub curve: Account<'info, CurveAccount>,
}

#[event]
pub struct TradeEvent {
    pub curve: Pubkey,
    pub buyer: Pubkey,
    pub quote: u64,
    pub tokens: u64,
    pub buy: bool,
}

#[event]
pub struct Graduated {
    pub curve: Pubkey,
    pub quote_amount: u64,
    pub token_amount: u64,
}

#[error_code]
pub enum LaunchError {
    NotTrading,
    BadPhase,
    BadName,
    BadSymbol,
    CurveRejected,
    LpNotBurned,
    WrongDex,
}
