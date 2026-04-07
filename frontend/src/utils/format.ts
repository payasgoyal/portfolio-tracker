export const formatCurrency = (value: number, currency: 'USD' | 'HKD' | 'INR'): string => {
  const localeMap: Record<'USD' | 'HKD' | 'INR', string> = {
    USD: 'en-US',
    HKD: 'zh-HK',
    INR: 'en-IN',
  };

  return new Intl.NumberFormat(localeMap[currency], {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(value);
};

export const formatPercent = (value: number): string => `${value.toFixed(2)}%`;
