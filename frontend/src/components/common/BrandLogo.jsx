const BASE = import.meta.env.BASE_URL;

/** The full Wasla logo: navy lettering on light screens, white lettering in dark mode. */
export default function BrandLogo({ className = '' }) {
  return (
    <span className={`brand-logo ${className}`}>
      <img className="brand-logo__light" src={`${BASE}images/wasla-logo-full.png`} alt="وصلة WASLA، سوق مواد البناء الرقمي" width="600" height="220" />
      <img className="brand-logo__dark" src={`${BASE}images/wasla-logo-full-light.png`} alt="" aria-hidden="true" width="600" height="220" />
    </span>
  );
}
