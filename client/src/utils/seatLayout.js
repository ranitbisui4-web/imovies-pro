export const DEFAULT_TIER_ORDER = ["BLACK_DIAMOND", "PLATINUM", "GOLDEN", "SILVER"];

export const TIER_META = {
  BLACK_DIAMOND: {
    key: "BLACK_DIAMOND",
    label: "Black Diamond",
    prefix: "BD",
    priceField: "blackDiamondSeatPrice",
    countField: "blackDiamondSeatCount",
    defaultPrice: 450,
    defaultCount: 12,
    accent: "text-cyan-300",
    pill: "border-cyan-500/40 bg-cyan-500/10 text-cyan-300",
  },
  PLATINUM: {
    key: "PLATINUM",
    label: "Platinum",
    prefix: "P",
    legacyPrefix: "B",
    priceField: "platinumSeatPrice",
    legacyPriceField: "balconySeatPrice",
    countField: "platinumSeatCount",
    legacyCountField: "balconySeatCount",
    defaultPrice: 320,
    defaultCount: 20,
    accent: "text-violet-300",
    pill: "border-violet-500/40 bg-violet-500/10 text-violet-300",
  },
  GOLDEN: {
    key: "GOLDEN",
    label: "Golden",
    prefix: "G",
    legacyPrefix: "M",
    priceField: "goldenSeatPrice",
    legacyPriceField: "middleSeatPrice",
    countField: "goldenSeatCount",
    legacyCountField: "middleSeatCount",
    defaultPrice: 220,
    defaultCount: 30,
    accent: "text-amber-300",
    pill: "border-amber-500/40 bg-amber-500/10 text-amber-300",
  },
  SILVER: {
    key: "SILVER",
    label: "Silver",
    prefix: "S",
    legacyPrefix: "L",
    priceField: "silverSeatPrice",
    legacyPriceField: "lowerSeatPrice",
    countField: "silverSeatCount",
    legacyCountField: "lowerSeatCount",
    defaultPrice: 140,
    defaultCount: 20,
    accent: "text-slate-300",
    pill: "border-slate-500/40 bg-slate-500/10 text-slate-300",
  },
};

export const normalizeSeatOrientation = (raw = {}) => {
  const screenPos = String(raw?.screenPosition || "TOP").toUpperCase();
  const validPositions = ["TOP", "BOTTOM", "LEFT", "RIGHT"];
  const seatsPerRow = Math.max(4, Math.min(20, Number(raw?.seatsPerRow) || 10));
  const rawAisle = Number(raw?.aisleGapAfter);
  const aisleGapAfter =
    Number.isFinite(rawAisle) && rawAisle >= 0 && rawAisle < seatsPerRow
      ? Math.floor(rawAisle)
      : Math.floor(seatsPerRow / 2);

  const validKeys = new Set(DEFAULT_TIER_ORDER);
  const incoming = Array.isArray(raw?.tierOrder)
    ? raw.tierOrder.map((k) => String(k || "").trim().toUpperCase()).filter((k) => validKeys.has(k))
    : [];
  const tierOrder = Array.from(new Set([...incoming, ...DEFAULT_TIER_ORDER]));

  return {
    screenPosition: validPositions.includes(screenPos) ? screenPos : "TOP",
    tierOrder,
    seatsPerRow,
    aisleGapAfter,
    numberingDirection: String(raw?.numberingDirection || "LTR").toUpperCase() === "RTL" ? "RTL" : "LTR",
  };
};

export const getTheatreSeatTiers = (theatre) => {
  const orientation = normalizeSeatOrientation(theatre?.seatOrientation);
  return orientation.tierOrder.map((key) => {
    const meta = TIER_META[key];
    const rawPrice =
      theatre?.[meta.priceField] ??
      (meta.legacyPriceField ? theatre?.[meta.legacyPriceField] : undefined) ??
      meta.defaultPrice;
    const rawCount =
      theatre?.[meta.countField] ??
      (meta.legacyCountField ? theatre?.[meta.legacyCountField] : undefined) ??
      meta.defaultCount;

    return {
      ...meta,
      price: Math.max(1, Number(rawPrice) || meta.defaultPrice),
      count: Math.max(0, Number.isFinite(Number(rawCount)) ? Number(rawCount) : meta.defaultCount),
    };
  });
};

export const getSeatPrice = (seatId, theatre) => {
  const code = String(seatId || "").trim().toUpperCase();
  const tiers = getTheatreSeatTiers(theatre);
  for (const tier of tiers) {
    if (
      code.startsWith(tier.prefix) ||
      (tier.legacyPrefix && code.startsWith(tier.legacyPrefix))
    ) {
      return tier.price;
    }
  }
  return 220;
};

export const buildTierRows = (tier, orientation) => {
  const seatsPerRow = orientation.seatsPerRow || 10;
  const rows = [];
  for (let start = 0; start < tier.count; start += seatsPerRow) {
    const rowSeats = [];
    const end = Math.min(tier.count, start + seatsPerRow);
    for (let idx = start + 1; idx <= end; idx += 1) {
      rowSeats.push(`${tier.prefix}${idx}`);
    }
    if (orientation.numberingDirection === "RTL") {
      rowSeats.reverse();
    }
    rows.push(rowSeats);
  }
  return rows;
};
