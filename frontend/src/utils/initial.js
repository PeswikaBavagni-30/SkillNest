// First letter or digit of a name, for avatars ("[TEST] Asha" -> "T", "" -> fallback)
export const getInitial = (name, fallback = "U") => {
  const match = (name || "").match(/[\p{L}\p{N}]/u);
  return match ? match[0].toUpperCase() : fallback;
};
