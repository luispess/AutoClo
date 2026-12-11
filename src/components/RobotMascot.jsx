import { useEffect, useRef } from 'react';

export default function RobotMascot() {
  const botRef = useRef(null);
  const faceRef = useRef(null);

  useEffect(() => {
    const face = faceRef.current;
    const bot = botRef.current;
    if (!face || !bot) return undefined;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return undefined;
    }

    function handleMove(e) {
      const r = bot.getBoundingClientRect();
      if (!r.width) return;
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height * 0.36;
      const dx = Math.max(-1, Math.min(1, (e.clientX - cx) / (window.innerWidth * 0.45)));
      const dy = Math.max(-1, Math.min(1, (e.clientY - cy) / (window.innerHeight * 0.45)));
      face.style.transform = `translate(${(dx * 5).toFixed(2)}px,${(dy * 3.5).toFixed(2)}px)`;
    }

    window.addEventListener('pointermove', handleMove, { passive: true });
    return () => window.removeEventListener('pointermove', handleMove);
  }, []);

  return (
    <div className="robot">
      <svg id="bot" ref={botRef} viewBox="0 0 320 380" aria-label="Robô do AutoClo acenando" role="img">
        <defs>
          <linearGradient id="gM" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#cdd6ff" />
            <stop offset=".30" stopColor="#8d98f6" />
            <stop offset=".68" stopColor="#5642cc" />
            <stop offset="1" stopColor="#281c6c" />
          </linearGradient>
          <linearGradient id="gM2" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#9aa6ff" />
            <stop offset="1" stopColor="#2a2270" />
          </linearGradient>
          <linearGradient id="gV" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0b1130" />
            <stop offset="1" stopColor="#02030b" />
          </linearGradient>
          <radialGradient id="gE" cx=".5" cy=".38" r=".75">
            <stop offset="0" stopColor="#e2fdff" />
            <stop offset=".42" stopColor="#4be8ff" />
            <stop offset="1" stopColor="#0a86ff" />
          </radialGradient>
          <radialGradient id="gC" cx=".5" cy=".4" r=".7">
            <stop offset="0" stopColor="#d9fcff" />
            <stop offset=".5" stopColor="#3fdcff" />
            <stop offset="1" stopColor="#1a6bff" />
          </radialGradient>
          <filter id="glow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="4.5" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <pattern id="scan" width="4" height="3.4" patternUnits="userSpaceOnUse">
            <rect width="4" height="1.1" y="2.3" fill="#031225" opacity=".55" />
          </pattern>
        </defs>

        <g className="float">
          {/* braço esquerdo */}
          <rect x="62" y="238" width="27" height="104" rx="13.5" fill="url(#gM)" transform="rotate(9 76 238)" />
          <circle cx="92" cy="240" r="19" fill="url(#gM)" />
          <circle cx="92" cy="240" r="9" fill="#1a2166" />
          <circle cx="92" cy="240" r="19" fill="none" stroke="#35d9ff" strokeOpacity=".55" strokeWidth="1.6" />

          {/* braço direito acenando */}
          <rect x="222" y="226" width="64" height="26" rx="13" fill="url(#gM)" transform="rotate(-10 236 238)" />
          <circle cx="228" cy="240" r="19" fill="url(#gM)" />
          <circle cx="228" cy="240" r="9" fill="#1a2166" />
          <circle cx="228" cy="240" r="19" fill="none" stroke="#35d9ff" strokeOpacity=".55" strokeWidth="1.6" />
          <g className="wave">
            <rect x="273" y="172" width="25" height="76" rx="12.5" fill="url(#gM)" />
            <rect x="271" y="182" width="29" height="7" rx="3.5" fill="#33dcff" filter="url(#glow)" opacity=".9" />
            <rect x="268" y="128" width="33" height="46" rx="15" fill="url(#gM)" />
            <rect x="269" y="100" width="7.5" height="34" rx="3.75" fill="url(#gM)" />
            <rect x="277.5" y="93" width="7.5" height="40" rx="3.75" fill="url(#gM)" />
            <rect x="286" y="97" width="7.5" height="37" rx="3.75" fill="url(#gM)" />
            <rect x="294.5" y="105" width="7" height="30" rx="3.5" fill="url(#gM)" />
            <rect x="256" y="140" width="11" height="28" rx="5.5" fill="url(#gM)" transform="rotate(-32 261 154)" />
            <circle cx="285" cy="152" r="5" fill="#3fe0ff" filter="url(#glow)" opacity=".85" />
          </g>
          <circle cx="286" cy="240" r="13.5" fill="url(#gM2)" />
          <circle cx="286" cy="240" r="5.5" fill="#33dcff" filter="url(#glow)" opacity=".8" />

          {/* tronco */}
          <path d="M96 224q0-14 14-14h100q14 0 14 14l-8 112q-2 18-20 18h-72q-18 0-20-18z" fill="url(#gM)" />
          <path d="M104 226q2-8 12-8" stroke="#eef1ff" strokeOpacity=".55" strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M99 250q-1 40 4 78" stroke="#35d9ff" strokeWidth="2.4" fill="none" opacity=".55" filter="url(#glow)" />
          <path d="M221 250q1 40-4 78" stroke="#b05cff" strokeWidth="2.4" fill="none" opacity=".55" filter="url(#glow)" />
          <polygon points="160,229 193,248 193,288 160,307 127,288 127,248" fill="#080d2e" stroke="#a5b1ff" strokeWidth="3.2" strokeLinejoin="round" />
          <g className="pulse">
            <polygon points="160,242 182,255 182,281 160,294 138,281 138,255" fill="url(#gC)" filter="url(#glow)" />
          </g>
          <polygon points="160,248 176,257 176,277 160,288 144,277 144,257" fill="none" stroke="#eaffff" strokeOpacity=".7" strokeWidth="1.6" />
          <rect x="136" y="316" width="48" height="5" rx="2.5" fill="#33dcff" opacity=".55" />
          <rect x="146" y="327" width="28" height="4" rx="2" fill="#33dcff" opacity=".35" />

          {/* pescoço */}
          <rect x="142" y="192" width="36" height="26" rx="9" fill="url(#gM2)" />
          <rect x="136" y="206" width="48" height="8" rx="4" fill="#161c5a" />

          {/* antenas */}
          <path d="M120 72Q104 46 92 28" stroke="#9aa9ff" strokeWidth="3.2" fill="none" strokeLinecap="round" />
          <path d="M200 72Q218 46 230 26" stroke="#9aa9ff" strokeWidth="3.2" fill="none" strokeLinecap="round" />
          <circle className="tip" cx="91" cy="25" r="7.5" fill="#86f4ff" filter="url(#glow)" />
          <circle className="tip t2" cx="231" cy="23" r="7.5" fill="#86f4ff" filter="url(#glow)" />

          {/* orelhas */}
          <ellipse cx="68" cy="134" rx="14" ry="27" fill="#0c1136" stroke="#31d8ff" strokeWidth="4.2" filter="url(#glow)" />
          <ellipse cx="68" cy="134" rx="6" ry="14" fill="#1b2468" />
          <ellipse cx="252" cy="134" rx="14" ry="27" fill="#0c1136" stroke="#43c4ff" strokeWidth="4.2" filter="url(#glow)" />
          <ellipse cx="252" cy="134" rx="6" ry="14" fill="#1b2468" />

          {/* cabeça */}
          <rect x="72" y="64" width="176" height="136" rx="64" fill="url(#gM)" />
          <path d="M82 126Q86 78 146 68" stroke="#f1f4ff" strokeOpacity=".7" strokeWidth="3.4" fill="none" strokeLinecap="round" />
          <path d="M75 156Q68 102 112 72" stroke="#33dcff" strokeWidth="3" fill="none" opacity=".9" filter="url(#glow)" />
          <path d="M246 118Q254 172 214 197" stroke="#b05cff" strokeWidth="3" fill="none" opacity=".9" filter="url(#glow)" />

          {/* viseira */}
          <rect x="90" y="86" width="140" height="96" rx="42" fill="url(#gV)" stroke="#7683ee" strokeOpacity=".55" strokeWidth="2" />
          <path d="M103 104Q110 94 138 91" stroke="#fff" strokeOpacity=".28" strokeWidth="3" fill="none" strokeLinecap="round" />
          <g id="face" ref={faceRef}>
            <g className="eye">
              <ellipse cx="127" cy="130" rx="15.5" ry="20" fill="url(#gE)" filter="url(#glow)" />
              <ellipse cx="127" cy="130" rx="15.5" ry="20" fill="url(#scan)" />
            </g>
            <g className="eye">
              <ellipse cx="193" cy="130" rx="15.5" ry="20" fill="url(#gE)" filter="url(#glow)" />
              <ellipse cx="193" cy="130" rx="15.5" ry="20" fill="url(#scan)" />
            </g>
            <path d="M142 158Q160 175 178 158" stroke="#5defff" strokeWidth="4.4" fill="none" strokeLinecap="round" filter="url(#glow)" />
          </g>
        </g>

        <g fill="#a8f3ff">
          <circle className="spark" cx="40" cy="70" r="2" />
          <circle className="spark" cx="276" cy="64" r="1.8" />
          <circle className="spark" cx="26" cy="190" r="1.6" />
          <circle className="spark" cx="300" cy="210" r="2" />
          <circle className="spark" cx="60" cy="300" r="1.5" />
          <circle className="spark" cx="250" cy="20" r="1.5" />
        </g>
      </svg>
    </div>
  );
}
