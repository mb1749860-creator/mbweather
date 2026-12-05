import React from 'react';

// Decorative sky scene: gradient, soft clouds, contrail and an airliner. Pure SVG, no network.
export function Sky() {
    return <div className="mb-sky" aria-hidden="true">
        <svg viewBox="0 0 400 190" preserveAspectRatio="xMidYMid slice" width="100%" height="100%">
            <defs>
                <linearGradient id="mbsky" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#0f3d91" />
                    <stop offset="0.55" stopColor="#4a90e2" />
                    <stop offset="1" stopColor="#bfe0fb" />
                </linearGradient>
                <linearGradient id="mbtrail" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" stopColor="#fff" stopOpacity="0" />
                    <stop offset="1" stopColor="#fff" stopOpacity="0.85" />
                </linearGradient>
                <radialGradient id="mbsun" cx="0.5" cy="0.5" r="0.5">
                    <stop offset="0" stopColor="#fff7d6" stopOpacity="0.95" />
                    <stop offset="1" stopColor="#fff7d6" stopOpacity="0" />
                </radialGradient>
            </defs>
            <rect width="400" height="190" fill="url(#mbsky)" />
            <circle cx="330" cy="40" r="46" fill="url(#mbsun)" />
            <g fill="#fff" opacity="0.28">
                <circle cx="40" cy="30" r="1.2" /><circle cx="90" cy="18" r="1" /><circle cx="150" cy="40" r="1.2" /><circle cx="220" cy="14" r="1" /><circle cx="270" cy="30" r="1.1" />
            </g>
            <g fill="#fff" opacity="0.55">
                <ellipse cx="60" cy="150" rx="60" ry="14" /><ellipse cx="95" cy="141" rx="34" ry="15" /><ellipse cx="30" cy="144" rx="26" ry="12" />
                <ellipse cx="320" cy="160" rx="70" ry="15" /><ellipse cx="350" cy="150" rx="38" ry="15" />
            </g>
            <g fill="#fff" opacity="0.85">
                <ellipse cx="200" cy="178" rx="120" ry="18" /><ellipse cx="150" cy="170" rx="48" ry="16" /><ellipse cx="250" cy="168" rx="50" ry="17" />
            </g>
            <rect x="-10" y="86" width="230" height="5" rx="2.5" fill="url(#mbtrail)" transform="rotate(-9 220 88)" />
            <rect x="0" y="100" width="190" height="3" rx="1.5" fill="url(#mbtrail)" opacity="0.6" transform="rotate(-9 220 88)" />
            <g transform="translate(222 70) rotate(-9)">
                <path d="M-8 6 L-34 -26 L-24 -26 L8 4 Z" fill="#dbe7f5" />
                <path d="M-26 6 L-50 -8 L-44 -8 L-12 6 Z" fill="#c4d4e8" />
                <path d="M-66 4 C-66 -4 -60 -8 -50 -8 L52 -8 C74 -8 92 -2 98 6 C92 12 76 15 52 15 L-48 15 C-58 15 -66 11 -66 4 Z" fill="#f4f8fd" />
                <path d="M-62 0 L-76 -30 L-64 -30 L-40 -8 Z" fill="#e0412f" />
                <path d="M54 -4 C70 -4 84 0 90 5 L56 5 Z" fill="#46526b" />
                <path d="M-20 14 L14 38 L26 38 L8 14 Z" fill="#c4d4e8" />
                <ellipse cx="2" cy="22" rx="12" ry="6" fill="#9fb2cc" />
                <g fill="#46526b">{[...Array(14)].map((_, i) => <circle key={i} cx={-40 + i * 6.5} cy={1} r="1.6" />)}</g>
                <rect x="-66" y="9" width="162" height="1.6" fill="#e0412f" opacity="0.8" />
            </g>
        </svg>
    </div>;
}
