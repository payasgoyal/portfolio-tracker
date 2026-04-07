# Investment Portfolio Tracker

A local-first personal investment portfolio tracker for a single user.  
The app supports Gold, Stocks, Fixed Deposits, and Crypto holdings with a unified dashboard showing live valuations in USD, HKD, and INR.

## Prerequisites

- Node.js 18+
- npm

## Installation

```bash
cd backend && npm install
cd ../frontend && npm install
```

## Run Locally

```bash
# Terminal 1
cd backend && npm run dev
# Terminal 2
cd frontend && npm run dev
```

- Backend: `http://localhost:3001`
- Frontend: `http://localhost:5173`

## Default Login Credentials

- Username: `admin`
- Password: `admin123`

## How To Add Assets

- Add stock ticker:
  - Open `Stocks` page
  - Enter `ticker`, `shares`, `avg buy price`, `currency`, and optional `exchange/notes`
  - Save the position
- Add fixed deposit:
  - Open `FD` page
  - Enter principal, interest rate, compounding frequency, start date, maturity date, and optional FD number/notes
  - Save the FD
- Add crypto coin:
  - Open `Crypto` page
  - Enter CoinGecko coin ID (e.g. `bitcoin`), ticker (e.g. `BTC`), quantity, avg buy price, and date
  - Save the holding

## Free APIs Used

- Gold price (XAU/USD):
  - `https://api.metals.live/v1/spot`
- Stock prices:
  - `yahoo-finance2` npm package (Yahoo Finance data)
- Crypto prices:
  - `https://api.coingecko.com/api/v3/simple/price`
- FX rates (USD -> HKD, INR):
  - `https://api.frankfurter.app/latest`
