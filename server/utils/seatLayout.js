const DEFAULT_TIER_ORDER = ["BLACK_DIAMOND", "PLATINUM", "GOLDEN", "SILVER"];

const TIER_DEFINITIONS = {
  BLACK_DIAMOND: {
    key: "BLACK_DIAMOND",
    label: "Black Diamond",
    prefix: "BD",
    priceField: "blackDiamondSeatPrice",
    countField: "blackDiamondSeatCount",
    defaultPrice: 450,
    defaultCount: 12,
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
  },
};

const normalizeTierOrder = (order) => {
  const validKeys = new Set(DEFAULT_TIER_ORDER);
  const incoming = Array.isArray(order)
    ? order.map((k) => String(k || "").trim().toUpperCase()).filter((k) => validKeys.has(k))
    : [];
  const merged = Array.from(new Set([...incoming, ...DEFAULT_TIER_ORDER]));
  return merged;
};

const normalizeSeatOrientation = (raw = {}) => {
  const screenPos = String(raw?.screenPosition || "TOP").toUpperCase();
  const validPositions = ["TOP", "BOTTOM", "LEFT", "RIGHT"];
  const seatsPerRow = Math.max(4, Math.min(20, Number(raw?.seatsPerRow) || 10));
  const rawAisle = Number(raw?.aisleGapAfter);
  const aisleGapAfter =
    Number.isFinite(rawAisle) && rawAisle >= 0 && rawAisle < seatsPerRow
      ? Math.floor(rawAisle)
      : Math.floor(seatsPerRow / 2);
  const dir = String(raw?.numberingDirection || "LTR").toUpperCase() === "RTL" ? "RTL" : "LTR";

  return {
    screenPosition: validPositions.includes(screenPos) ? screenPos : "TOP",
    tierOrder: normalizeTierOrder(raw?.tierOrder),
    seatsPerRow,
    aisleGapAfter,
    numberingDirection: dir,
  };
};

const getTheatreSeatTiers = (theatre) => {
  const orientation = normalizeSeatOrientation(theatre?.seatOrientation);
  return orientation.tierOrder.map((key) => {
    const def = TIER_DEFINITIONS[key];
    const rawPrice =
      theatre?.[def.priceField] ??
      (def.legacyPriceField ? theatre?.[def.legacyPriceField] : undefined) ??
      def.defaultPrice;
    const rawCount =
      theatre?.[def.countField] ??
      (def.legacyCountField ? theatre?.[def.legacyCountField] : undefined) ??
      def.defaultCount;

    return {
      key: def.key,
      label: def.label,
      prefix: def.prefix,
      legacyPrefix: def.legacyPrefix || null,
      price: Math.max(1, Number(rawPrice) || def.defaultPrice),
      count: Math.max(0, Number.isFinite(Number(rawCount)) ? Number(rawCount) : def.defaultCount),
    };
  });
};

const getSeatPrice = (seatId, theatre) => {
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

const validateSeatsForTheatre = (seats, theatre) => {
  const uniqueSeats = Array.from(
    new Set((seats || []).map((s) => String(s).trim().toUpperCase()).filter(Boolean))
  );
  if (uniqueSeats.length === 0) return { valid: false, seats: [] };

  const tiers = getTheatreSeatTiers(theatre);
  const maxByPrefix = new Map();
  for (const tier of tiers) {
    maxByPrefix.set(tier.prefix, tier.count);
    if (tier.legacyPrefix) maxByPrefix.set(tier.legacyPrefix, tier.count);
  }

  for (const seatId of uniqueSeats) {
    const match = seatId.match(/^(BD|[PGSBML])(\d+)$/);
    if (!match) return { valid: false, seats: [] };
    const prefix = match[1];
    const num = Number(match[2]);
    const maxCount = maxByPrefix.get(prefix) ?? 0;
    if (num < 1 || num > maxCount) return { valid: false, seats: [] };
  }

  return { valid: true, seats: uniqueSeats };
};

module.exports = {
  DEFAULT_TIER_ORDER,
  TIER_DEFINITIONS,
  normalizeTierOrder,
  normalizeSeatOrientation,
  getTheatreSeatTiers,
  getSeatPrice,
  validateSeatsForTheatre,
};
