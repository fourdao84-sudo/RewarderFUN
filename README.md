# Rewarder.Fun

## 🚀 Overview

**Rewarder.Fun** is a professional holder reward distribution platform for Solana tokens. It allows token creators to automatically distribute rewards (SOL or SPL tokens) to their holders based on configurable eligibility criteria.

### Key Features

- **Normalized Distribution**: 100% of the distribution amount is always sent to eligible holders
- **Auto-Run Rewards**: Set it and forget it with automated scheduled distributions
- **Smart Eligibility**: Advanced holder analysis with configurable criteria
- **LP Exclusion**: Liquidity pools and bonding curves automatically excluded
- **Real-Time Logging**: WebSocket-powered live transaction updates

---

## 🔧 Getting Started

1. **Create an Account** - Sign up with your email
2. **Import Your Wallet** - Private key or seed phrase (AES-256 encrypted)
3. **Discover Tokens** - Auto-discovery of pump.fun tokens from your wallet
4. **Configure Reward Mode** - Choose from 4 distribution modes
5. **Distribute Rewards** - Manual or automatic distributions

---

## 🎯 Reward Distribution Modes

### Reflections (Standard)
Basic proportional distribution to all holders based on their share of the supply.
- All holders with balance > 0 are eligible
- Rewards distributed proportionally to holdings
- 100% of amount always distributed (normalized)

### Decay Reflections
Rewards that grow with holding time. Longer holds earn higher multipliers.
- Multiplier increases up to configured maximum (1.1x - 3x)
- Resets if holder sells any tokens
- Configurable period (1-30 days)

### Loyalty Rewards
Exclusive rewards for holders who haven't sold for a minimum period.
- Only holders without sells for X days are eligible
- Timer resets completely on any sell
- Configurable minimum hold (1-90 days)

### Re-Entry Penalty
Excludes wallets that sold and re-bought within a cooldown period.
- Tracks wallets that exit and re-enter
- Applies cooldown penalty after re-buy
- Configurable cooldown (1-168 hours)

---

## 📊 Distribution Logic

### Normalized Proportional Distribution
```
holder_reward = (holder_percentage / total_eligible_percentage) × total_amount
```

**Example**: If eligible holders own 60% of supply combined, a holder with 10% of supply receives 10/60 = 16.67% of the total distribution.

### Eligibility Threshold
Minimum **0.05%** of token supply required for reward eligibility.

### Automatic Exclusions
- Top holder (usually bonding curve/LP)
- Raydium AMM pools
- Other known LP addresses

### Batch Processing
- SOL: Up to 20 recipients per transaction
- SPL Tokens: Up to 7 recipients per transaction

---

## ⚡ Auto-Run System

Enable automatic distributions without manual intervention:
1. Configure and save a reward mode
2. Toggle "Auto-Run Rewards" switch
3. Set distribution amount (SOL)
4. Ensure sufficient wallet balance

The system handles:
- Automatic holder rescanning
- Balance verification
- Scheduled distributions
- Transaction logging with "Auto" badge

---

## 🛠️ Technical Architecture

### Stack
- **Frontend**: React + Vite + TypeScript
- **Styling**: Tailwind CSS + Shadcn UI
- **Blockchain**: Solana (mainnet-beta + devnet)
- **Backend**: Supabase (database + edge functions)

### Edge Functions
| Function | Description |
|----------|-------------|
| `scan-token-holders` | Analyzes holder wallets and calculates eligibility |
| `execute-rewards` | Handles SOL/SPL distributions with batching |
| `auto-run-rewards` | Cron-triggered automatic distribution runner |
| `fetch-token-metadata` | Retrieves token data from DexScreener |

### External Integrations
- **Helius API**: High-performance Solana RPC
- **DexScreener**: Real-time token prices
- **Jupiter**: Token swaps for SPL distributions
- **Solscan**: Transaction explorer links

---

## 🔒 Security

- Private keys encrypted with AES-256
- Row-Level Security (RLS) per user
- Server-side only key decryption
- Authenticated session required

### Best Practices
- Use dedicated wallet for distributions
- Test on devnet first
- Monitor balance with Auto-Run enabled
- Verify transactions on Solscan

---

## 🌐 Networks

| Network | Purpose |
|---------|---------|
| Mainnet-Beta | Production distributions |
| Devnet | Testing with free SOL from faucet |

---

## 📄 License

MIT License - Built for the Solana community
