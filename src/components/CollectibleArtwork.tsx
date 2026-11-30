import { useId } from 'react';
import {
  BLUEPRINTS_BY_ID,
  CITY_STAMPS_BY_ID,
  STAMP_INK_FINISHES,
} from '../sim/logbook';
import type { StampInkFinish } from '../sim/logbook';

interface CityStampSvgProps {
  stampId: string;
  finish?: StampInkFinish;
  size?: number;
  locked?: boolean;
  className?: string;
}

/**
 * Bespoke minimalist passport / eki-style vector SVG stamp for major ANZ cities.
 */
export function CityStampSvg({
  stampId,
  finish = 'charcoal',
  size = 76,
  locked = false,
  className = '',
}: CityStampSvgProps) {
  const uid = useId().replace(/:/g, '');
  const stamp = CITY_STAMPS_BY_ID[stampId];
  const ink = STAMP_INK_FINISHES[finish];
  const isGold = finish === 'gold' && !locked;
  const gradId = `gold-foil-${uid}`;
  const strokeColor = locked ? '#9A968B' : isGold ? `url(#${gradId})` : ink.color;
  const code = stamp?.code ?? 'ANZ';

  const renderMotif = () => {
    switch (stampId) {
      case 'stamp-syd':
        // Sydney Opera House billowing sails over Port Jackson waterlines
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 57 Q31 32 45 36 Q38 46 39 57" />
            <path d="M37 57 Q48 25 65 31 Q56 44 57 57" />
            <path d="M55 57 Q64 38 76 43 Q69 50 70 57" />
            <line x1="18" y1="57" x2="82" y2="57" />
            <path d="M24 63 Q34 60 44 63 T64 63 T78 63" strokeWidth="1.6" />
          </g>
        );
      case 'stamp-akl':
        // Auckland Sky Tower spire & Waitematā harbour waves
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
            <line x1="50" y1="19" x2="50" y2="30" />
            <path d="M44 34 L56 34 L54 41 L46 41 Z" />
            <line x1="47" y1="41" x2="44" y2="58" />
            <line x1="53" y1="41" x2="56" y2="58" />
            <line x1="40" y1="58" x2="60" y2="58" />
            <path d="M22 63 Q32 59 42 63 T62 63 T78 63" strokeWidth="1.6" />
            <circle cx="50" cy="37.5" r="1.4" fill={strokeColor} stroke="none" />
          </g>
        );
      case 'stamp-zqn':
        // Remarkables jagged alpine peaks & Lake Wakatipu reflection
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="19,56 34,34 44,46 56,26 70,45 81,56" />
            <polyline points="50,35 56,39 61,34" strokeWidth="1.6" />
            <line x1="18" y1="56" x2="82" y2="56" />
            <line x1="28" y1="62" x2="72" y2="62" strokeWidth="1.6" strokeDasharray="4 3" />
          </g>
        );
      case 'stamp-wlg':
        // Cook Strait wind-vane & streaming gusts
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
            <line x1="50" y1="24" x2="50" y2="61" />
            <line x1="25" y1="36" x2="74" y2="36" />
            <polyline points="67,31 75,36 67,41" />
            <polygon points="25,36 33,32 33,40" fill={strokeColor} />
            <path d="M22 48 Q35 44 45 48" strokeWidth="1.7" />
            <path d="M55 51 Q67 47 78 51" strokeWidth="1.7" />
            <line x1="41" y1="61" x2="59" y2="61" />
          </g>
        );
      case 'stamp-bne':
        // Brisbane River bend & Story Bridge cantilever arch
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 51 L31 35 L43 43 L50 32 L57 43 L69 35 L79 51" />
            <line x1="19" y1="51" x2="81" y2="51" />
            <path d="M20 60 C34 54, 42 66, 56 59 C66 54, 73 59, 80 57" strokeWidth="2" />
          </g>
        );
      case 'stamp-mel':
        // Melbourne W-class tram silhouette & Hoddle street grid
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M44 26 L50 32 L56 26" strokeWidth="1.8" />
            <rect x="27" y="33" width="46" height="22" rx="4" />
            <line x1="27" y1="45" x2="73" y2="45" strokeWidth="1.6" />
            <line x1="39" y1="33" x2="39" y2="45" strokeWidth="1.6" />
            <line x1="50" y1="33" x2="50" y2="45" strokeWidth="1.6" />
            <line x1="61" y1="33" x2="61" y2="45" strokeWidth="1.6" />
            <line x1="21" y1="61" x2="79" y2="61" strokeWidth="1.7" />
            <line x1="34" y1="55" x2="31" y2="61" strokeWidth="1.7" />
            <line x1="66" y1="55" x2="69" y2="61" strokeWidth="1.7" />
          </g>
        );
      case 'stamp-per':
        // Perth Indian Ocean horizon sun & rays
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M34 52 A16 16 0 0 1 66 52" />
            <line x1="50" y1="24" x2="50" y2="30" />
            <line x1="31" y1="32" x2="35" y2="36" />
            <line x1="69" y1="32" x2="65" y2="36" />
            <line x1="23" y1="45" x2="29" y2="47" />
            <line x1="77" y1="45" x2="71" y2="47" />
            <line x1="19" y1="52" x2="81" y2="52" />
            <path d="M25 59 Q38 56 50 59 T75 59" strokeWidth="1.6" />
          </g>
        );
      case 'stamp-sin':
        // Singapore Marina Bay triple towers & SkyPark arc
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 33 Q50 26 78 32 L76 37 Q50 32 24 37 Z" />
            <line x1="33" y1="36" x2="31" y2="57" />
            <line x1="38" y1="36" x2="39" y2="57" />
            <line x1="48" y1="35" x2="47" y2="57" />
            <line x1="53" y1="35" x2="54" y2="57" />
            <line x1="63" y1="36" x2="62" y2="57" />
            <line x1="68" y1="36" x2="69" y2="57" />
            <line x1="20" y1="57" x2="80" y2="57" />
            <path d="M24 63 Q37 60 50 63 T76 63" strokeWidth="1.6" />
          </g>
        );
      case 'stamp-hnd':
        // Tokyo Haneda Mt. Fuji peak & minimalist Torii gate
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 57 L41 28 L59 28 L82 57" strokeWidth="1.9" />
            <polyline points="37,34 44,37 50,33 56,37 63,34" strokeWidth="1.5" />
            {/* Torii gate foreground */}
            <path d="M31 41 Q50 45 69 41" strokeWidth="2.5" />
            <line x1="35" y1="47" x2="65" y2="47" />
            <line x1="40" y1="43" x2="40" y2="58" />
            <line x1="60" y1="43" x2="60" y2="58" />
            <line x1="20" y1="58" x2="80" y2="58" />
          </g>
        );
      case 'stamp-tpe':
        // Taipei 101 stepped pagoda spire & cloud accent
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <line x1="50" y1="18" x2="50" y2="27" />
            <polygon points="46,27 54,27 52,33 48,33" />
            <polygon points="43,33 57,33 54,40 46,40" />
            <polygon points="42,40 58,40 55,47 45,47" />
            <polygon points="41,47 59,47 56,57 44,57" />
            <path d="M22 44 Q28 40 35 44" strokeWidth="1.6" />
            <path d="M65 39 Q71 35 78 39" strokeWidth="1.6" />
            <line x1="20" y1="57" x2="80" y2="57" />
          </g>
        );
      case 'stamp-hkg':
        // Hong Kong Victoria Harbour battened junk sail & Peak silhouette
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M34 53 Q37 31 61 25 Q63 40 59 53 Z" />
            <line x1="37" y1="35" x2="61" y2="32" strokeWidth="1.4" />
            <line x1="35" y1="42" x2="60" y2="40" strokeWidth="1.4" />
            <line x1="35" y1="48" x2="59" y2="47" strokeWidth="1.4" />
            <path d="M25 53 L73 53 L66 60 L32 60 Z" />
            <path d="M20 64 Q35 61 50 64 T80 64" strokeWidth="1.6" />
          </g>
        );
      case 'stamp-dps':
        // Bali Candi Bentar split temple gate & tropical horizon
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="24,57 24,51 29,51 29,44 34,44 34,36 39,36 43,25 43,57" />
            <polyline points="76,57 76,51 71,51 71,44 66,44 66,36 61,36 57,25 57,57" />
            <circle cx="50" cy="39" r="3.5" strokeWidth="1.6" />
            <line x1="18" y1="57" x2="82" y2="57" />
            <path d="M25 63 Q38 60 50 63 T75 63" strokeWidth="1.6" />
          </g>
        );
      case 'stamp-nan':
        // Nadi South Pacific palms, sun & lagoon arc
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="64" cy="34" r="7" />
            <path d="M40 57 Q42 44 47 34" />
            <path d="M47 34 Q36 30 28 36" />
            <path d="M47 34 Q40 24 31 27" />
            <path d="M47 34 Q53 24 61 28" />
            <path d="M47 34 Q55 34 60 41" />
            <path d="M22 57 Q48 52 78 57" />
            <path d="M26 63 Q40 60 54 63 T76 63" strokeWidth="1.6" />
          </g>
        );
      case 'stamp-lhr':
        // London Elizabeth Tower (Big Ben) clockface & Westminster Bridge arches
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="50,18 45,31 55,31" />
            <rect x="43" y="31" width="14" height="14" />
            <circle cx="50" cy="38" r="4.2" strokeWidth="1.6" />
            <polyline points="50,35.6 50,38 52.2,38" strokeWidth="1.4" />
            <rect x="44" y="45" width="12" height="12" />
            <path d="M19 57 Q28 49 37 57 Q44 51 50 57 Q56 51 63 57 Q72 49 81 57" strokeWidth="1.8" />
            <line x1="18" y1="57" x2="82" y2="57" />
          </g>
        );
      case 'stamp-dxb':
        // Dubai tapered Burj spire, desert crescent & horizon
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <line x1="50" y1="17" x2="50" y2="27" />
            <polyline points="48,27 52,27 53,36 47,36 48,27" />
            <polyline points="45,36 55,36 57,46 43,46 45,36" />
            <polyline points="40,46 60,46 63,57 37,57 40,46" />
            <path d="M29 29 A7 7 0 1 0 36 37 A5.2 5.2 0 1 1 29 29 Z" strokeWidth="1.6" />
            <path d="M18 57 Q30 51 40 57" strokeWidth="1.6" />
            <path d="M60 57 Q71 52 82 57" strokeWidth="1.6" />
            <line x1="18" y1="57" x2="82" y2="57" />
          </g>
        );
      case 'stamp-doh':
        // Doha Arabian dhow lateen sail & Corniche bay waterlines
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <path d="M35 51 Q43 27 65 23 Q58 39 60 51 Z" />
            <line x1="48" y1="26" x2="46" y2="51" strokeWidth="1.6" />
            <path d="M24 51 L74 51 L67 58 L31 58 Z" />
            <line x1="21" y1="43" x2="21" y2="51" strokeWidth="1.6" />
            <line x1="26" y1="38" x2="26" y2="51" strokeWidth="1.6" />
            <path d="M20 63 Q35 60 50 63 T80 63" strokeWidth="1.6" />
          </g>
        );
      case 'stamp-lax':
        // Los Angeles LAX Theme Building parabolic arches & California palms
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <path d="M23 57 Q50 18 77 57" />
            <path d="M32 57 Q50 30 68 57" strokeWidth="1.7" />
            <ellipse cx="50" cy="40" rx="11" ry="4.2" />
            <line x1="50" y1="44" x2="50" y2="57" />
            <path d="M22 44 Q18 39 14 42" strokeWidth="1.5" />
            <path d="M22 44 Q24 37 29 39" strokeWidth="1.5" />
            <line x1="22" y1="44" x2="21" y2="57" strokeWidth="1.6" />
            <line x1="18" y1="57" x2="82" y2="57" />
          </g>
        );
      case 'stamp-jfk':
        // New York Art Deco skyscraper spire & harbour rays
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <line x1="50" y1="17" x2="50" y2="27" />
            <polygon points="46,27 54,27 55,34 45,34" />
            <rect x="42" y="34" width="16" height="9" />
            <rect x="38" y="43" width="24" height="14" />
            <line x1="50" y1="34" x2="50" y2="57" strokeWidth="1.4" />
            <line x1="26" y1="31" x2="33" y2="35" strokeWidth="1.5" />
            <line x1="74" y1="31" x2="67" y2="35" strokeWidth="1.5" />
            <line x1="24" y1="41" x2="32" y2="42" strokeWidth="1.5" />
            <line x1="76" y1="41" x2="68" y2="42" strokeWidth="1.5" />
            <line x1="18" y1="57" x2="82" y2="57" />
          </g>
        );
      case 'stamp-scl':
        // Santiago snow-capped Andes Cordillera & soaring condor silhouette
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="18,57 32,37 42,46 53,26 65,44 74,34 82,57" />
            <polyline points="47,35 53,38 58,34" strokeWidth="1.5" />
            <polyline points="28,43 32,45 36,42" strokeWidth="1.4" />
            {/* Soaring Andean condor above the ridge */}
            <path d="M27 28 Q33 23 38 28 Q43 23 49 28" strokeWidth="1.7" />
            <line x1="18" y1="57" x2="82" y2="57" />
            <line x1="28" y1="62" x2="72" y2="62" strokeWidth="1.5" strokeDasharray="3 3" />
          </g>
        );
      case 'stamp-eze':
        // Buenos Aires Obelisco spire, sun rays & Río de la Plata waterlines
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="50,18 46.5,25 53.5,25" />
            <polygon points="46.5,25 53.5,25 55.5,57 44.5,57" />
            <line x1="50" y1="25" x2="50" y2="57" strokeWidth="1.2" opacity="0.55" />
            {/* Sol de Mayo horizon rays */}
            <path d="M25 57 A25 25 0 0 1 39 36" strokeWidth="1.5" />
            <path d="M75 57 A25 25 0 0 0 61 36" strokeWidth="1.5" />
            <line x1="28" y1="36" x2="34" y2="41" strokeWidth="1.5" />
            <line x1="72" y1="36" x2="66" y2="41" strokeWidth="1.5" />
            <line x1="18" y1="57" x2="82" y2="57" />
            <path d="M23 63 Q36 60 50 63 T77 63" strokeWidth="1.6" />
          </g>
        );
      case 'stamp-gru':
        // São Paulo Octávio Frias X-shaped cable-stayed bridge & skyline
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            {/* Iconic X-pylon mast */}
            <line x1="38" y1="57" x2="58" y2="21" strokeWidth="2.3" />
            <line x1="62" y1="57" x2="42" y2="21" strokeWidth="2.3" />
            {/* Sweeping fan stay cables */}
            <line x1="46" y1="29" x2="22" y2="52" strokeWidth="1.25" />
            <line x1="48" y1="34" x2="30" y2="52" strokeWidth="1.25" />
            <line x1="54" y1="29" x2="78" y2="52" strokeWidth="1.25" />
            <line x1="52" y1="34" x2="70" y2="52" strokeWidth="1.25" />
            {/* Curved bridge deck & Pinheiros river line */}
            <path d="M18 53 Q50 47 82 53" strokeWidth="2.2" />
            <line x1="20" y1="58" x2="80" y2="58" strokeWidth="1.5" />
          </g>
        );
      case 'stamp-chc':
      default:
        // Christchurch cathedral spire & Canterbury plains compass
        return (
          <g fill="none" stroke={strokeColor} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="50,21 43,43 57,43" />
            <rect x="36" y="43" width="28" height="14" />
            <path d="M46 57 L46 49 A4 4 0 0 1 54 49 L54 57" strokeWidth="1.7" />
            <polyline points="20,57 31,47 36,52" strokeWidth="1.7" />
            <polyline points="64,52 70,45 80,57" strokeWidth="1.7" />
            <line x1="18" y1="57" x2="82" y2="57" />
          </g>
        );
    }
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      className={`city-stamp-svg ${locked ? 'locked' : ''} ${className}`}
      aria-label={stamp ? `${stamp.city} (${stamp.code}) stamp` : 'City stamp'}
    >
      {isGold ? (
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#D7AE57" />
            <stop offset="48%" stopColor="#9B6E18" />
            <stop offset="100%" stopColor="#E4C16F" />
          </linearGradient>
        </defs>
      ) : null}

      {/* Archival ink wash tint */}
      {!locked ? (
        <circle cx="50" cy="50" r="45" fill={ink.bgTint} />
      ) : null}

      {/* Outer passport double ring */}
      <circle
        cx="50"
        cy="50"
        r="45"
        fill="none"
        stroke={strokeColor}
        strokeWidth={locked ? '1.8' : '2.6'}
        strokeDasharray={locked ? '4 4' : undefined}
      />
      <circle
        cx="50"
        cy="50"
        r="39.5"
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.1"
        strokeDasharray="2 2.5"
        opacity={locked ? 0.55 : 0.85}
      />

      {/* Landmark vector motif */}
      <g opacity={locked ? 0.35 : 1}>{renderMotif()}</g>

      {/* Crisp IATA code cancellation bar */}
      <text
        x="50"
        y="79"
        textAnchor="middle"
        fill={strokeColor}
        fontFamily="'IBM Plex Mono', monospace"
        fontSize="12.5"
        fontWeight="700"
        letterSpacing="2.2"
        opacity={locked ? 0.5 : 1}
      >
        {code}
      </text>
    </svg>
  );
}

interface BlueprintSvgProps {
  blueprintId: string;
  compact?: boolean;
  locked?: boolean;
  className?: string;
}

/**
 * Minimalist technical side-profile SVG aircraft blueprints for the Collector shelf & Fleet Drawer.
 */
export function BlueprintSvg({
  blueprintId,
  compact = false,
  locked = false,
  className = '',
}: BlueprintSvgProps) {
  const uid = useId().replace(/:/g, '');
  const bp = BLUEPRINTS_BY_ID[blueprintId];
  const accent = locked ? '#8D897E' : bp?.accentColor ?? '#2C6E7F';
  const secondary = locked ? '#A8A396' : bp?.secondaryColor ?? '#C45335';
  const goldGradId = `bp-gold-${uid}`;
  const isGold = blueprintId === 'bp-gold-b747sp' && !locked;
  const strokeMain = isGold ? `url(#${goldGradId})` : accent;

  const renderProfile = () => {
    switch (blueprintId) {
      case 'bp-retro-anz-widebody':
        // Classic 1970s widebody with retro cheatline & swept tail
        return (
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            {/* Fuselage */}
            <path
              d="M36 52 L176 52 C192 52 204 56 208 61 C204 64 192 66 176 66 L44 66 L26 60 Z"
              stroke={strokeMain}
              strokeWidth="2.1"
            />
            {/* Tailfin */}
            <path
              d="M38 52 L18 22 L36 22 L58 52"
              stroke={strokeMain}
              strokeWidth="2.1"
            />
            {/* Retro cheatline & tail stripe */}
            <line x1="42" y1="58" x2="196" y2="58" stroke={secondary} strokeWidth="2.2" />
            <path d="M25 27 L41 49" stroke={secondary} strokeWidth="2.6" />
            {/* Wing root + underwing engine */}
            <path d="M104 62 L138 66 L108 71 Z" stroke={strokeMain} strokeWidth="1.7" />
            <rect x="122" y="67" width="21" height="7" rx="3" stroke={strokeMain} strokeWidth="1.7" />
            {/* Cockpit glass */}
            <path d="M192 55 L199 57 L193 58" stroke={strokeMain} strokeWidth="1.6" />
          </g>
        );
      case 'bp-tasman-trijet':
        // Classic Tasman Tri-Jet with S-duct #2 tail engine
        return (
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            {/* Fuselage */}
            <path
              d="M38 53 L178 53 C194 53 205 57 209 61 C203 65 190 66 176 66 L46 66 L28 60 Z"
              stroke={strokeMain}
              strokeWidth="2.1"
            />
            {/* S-duct intake & swept T-fin */}
            <path
              d="M42 53 L26 24 L42 24 L62 53"
              stroke={strokeMain}
              strokeWidth="2.1"
            />
            <rect x="40" y="42" width="18" height="7" rx="2.5" stroke={secondary} strokeWidth="1.9" />
            {/* Rear fuselage engine pod + underwing pod */}
            <rect x="52" y="57" width="18" height="6.5" rx="2.5" stroke={strokeMain} strokeWidth="1.7" />
            <rect x="118" y="67" width="20" height="6.5" rx="2.5" stroke={strokeMain} strokeWidth="1.7" />
            {/* Cheatline */}
            <line x1="56" y1="59" x2="196" y2="59" stroke={secondary} strokeWidth="1.8" strokeDasharray="10 3" />
          </g>
        );
      case 'bp-gold-b747sp':
        // Stubby high-hump B747SP long-range profile
        return (
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            {/* Iconic upper deck hump + compact fuselage */}
            <path
              d="M42 53 L126 53 C136 53 142 44 156 44 L178 44 C194 44 205 53 210 60 C204 65 192 66 178 66 L50 66 L32 60 Z"
              stroke={strokeMain}
              strokeWidth="2.2"
            />
            {/* Tall SP tailfin */}
            <path
              d="M44 53 L20 18 L39 18 L64 53"
              stroke={strokeMain}
              strokeWidth="2.2"
            />
            {/* Upper-deck windows & gold stripe */}
            <line x1="156" y1="49" x2="180" y2="49" stroke={secondary} strokeWidth="1.7" strokeDasharray="2 3" />
            <line x1="48" y1="59" x2="198" y2="59" stroke={strokeMain} strokeWidth="2.3" />
            {/* Twin underwing pods */}
            <rect x="112" y="67" width="17" height="6.5" rx="2.5" stroke={strokeMain} strokeWidth="1.7" />
            <rect x="136" y="68" width="15" height="6" rx="2.5" stroke={strokeMain} strokeWidth="1.6" />
          </g>
        );
      case 'bp-pacific-sst':
      default:
        // Droop-nose ogival supersonic delta profile
        return (
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            {/* Needle fuselage with droop nose */}
            <path
              d="M28 57 L172 54 L214 62 L176 62 L32 62 Z"
              stroke={strokeMain}
              strokeWidth="2.1"
            />
            {/* Tall swept SST fin */}
            <path
              d="M36 57 L20 28 L35 28 L56 56"
              stroke={strokeMain}
              strokeWidth="2.1"
            />
            {/* Long ogival delta wing & underwing nacelles */}
            <path
              d="M72 62 L152 62 L106 69 L62 67 Z"
              stroke={secondary}
              strokeWidth="1.9"
            />
            <rect x="74" y="65" width="24" height="5.5" rx="1.5" stroke={strokeMain} strokeWidth="1.7" />
            {/* Mach shock lines */}
            <line x1="214" y1="62" x2="178" y2="28" stroke={secondary} strokeWidth="1.1" strokeDasharray="3 3" opacity="0.65" />
          </g>
        );
    }
  };

  return (
    <svg
      width={compact ? 116 : 240}
      height={compact ? 42 : 88}
      viewBox="0 0 240 88"
      className={`blueprint-svg ${locked ? 'locked' : ''} ${className}`}
      aria-label={bp ? `${bp.name} technical blueprint` : 'Aircraft blueprint'}
    >
      {isGold ? (
        <defs>
          <linearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#D7AE57" />
            <stop offset="50%" stopColor="#9B6E18" />
            <stop offset="100%" stopColor="#E4C16F" />
          </linearGradient>
        </defs>
      ) : null}

      {/* Archival drafting grid & datum axis */}
      {!compact ? (
        <g stroke={locked ? 'rgba(30,34,38,0.08)' : 'rgba(44,110,127,0.14)'} strokeWidth="0.8">
          <line x1="8" y1="60" x2="232" y2="60" strokeDasharray="4 4" />
          <line x1="120" y1="8" x2="120" y2="80" strokeDasharray="3 4" />
          <rect x="4" y="4" width="232" height="80" rx="5" fill="none" />
          {/* Dimension ticks */}
          <line x1="22" y1="78" x2="212" y2="78" />
          <line x1="22" y1="75" x2="22" y2="81" />
          <line x1="212" y1="75" x2="212" y2="81" />
        </g>
      ) : null}

      <g opacity={locked ? 0.35 : 1}>{renderProfile()}</g>
    </svg>
  );
}
