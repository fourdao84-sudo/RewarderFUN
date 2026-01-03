import { useState, useEffect, useCallback } from "react";

const CACHE_DURATION = 60000; // 60 seconds

interface CachedPrice {
  price: number;
  timestamp: number;
}

let cachedPrice: CachedPrice | null = null;

export function useSolPrice() {
  const [solPrice, setSolPrice] = useState<number>(cachedPrice?.price || 190);
  const [loading, setLoading] = useState(!cachedPrice || Date.now() - cachedPrice.timestamp > CACHE_DURATION);

  const fetchPrice = useCallback(async () => {
    // Check cache first
    if (cachedPrice && Date.now() - cachedPrice.timestamp < CACHE_DURATION) {
      setSolPrice(cachedPrice.price);
      setLoading(false);
      return cachedPrice.price;
    }

    try {
      // Try CoinGecko first
      const cgResponse = await fetch(
        "https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd",
        { signal: AbortSignal.timeout(5000) }
      );
      
      if (cgResponse.ok) {
        const data = await cgResponse.json();
        const price = data?.solana?.usd;
        if (price && typeof price === "number") {
          cachedPrice = { price, timestamp: Date.now() };
          setSolPrice(price);
          setLoading(false);
          return price;
        }
      }
    } catch (e) {
      console.log("CoinGecko failed, trying Jupiter...");
    }

    try {
      // Fallback to Jupiter
      const jupResponse = await fetch(
        "https://api.jup.ag/price/v2?ids=So11111111111111111111111111111111111111112",
        { signal: AbortSignal.timeout(5000) }
      );
      
      if (jupResponse.ok) {
        const data = await jupResponse.json();
        const price = data?.data?.["So11111111111111111111111111111111111111112"]?.price;
        if (price && typeof price === "number") {
          cachedPrice = { price, timestamp: Date.now() };
          setSolPrice(price);
          setLoading(false);
          return price;
        }
      }
    } catch (e) {
      console.log("Jupiter API also failed");
    }

    setLoading(false);
    return solPrice; // Return current price if all APIs fail
  }, [solPrice]);

  useEffect(() => {
    fetchPrice();
  }, []);

  return { solPrice, loading, refresh: fetchPrice };
}
