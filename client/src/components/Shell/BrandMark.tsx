/** App brand logo mark. */
export const BrandMark = ({ size = 28 }: { size?: number }) => (
  <img
    src="/logo.png"
    alt=""
    width={size}
    height={size}
    aria-hidden="true"
    className="brand-mark"
    style={{ borderRadius: Math.round(size * 0.24), objectFit: 'cover', display: 'block', flexShrink: 0 }}
  />
);
