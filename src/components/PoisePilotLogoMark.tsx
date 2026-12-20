import React from 'react';

/**
 * PoisePilot logomark — the pixel waveform from poisepilot.com.
 * Rendered as inline SVG so it inherits `color` (currentColor) and
 * can be styled freely with className.
 *
 * The master geometry is brand/poisepilot-mark-*.svg, scaled into the same
 * 106..918 box the old mark used so every caller keeps its viewBox.
 */
export const PoisePilotLogoMark: React.FC<{
    size?: number;
    className?: string;
}> = ({ size = 18, className = '' }) => (
    <svg
        width={size}
        height={size}
        viewBox="106 106 812 812"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
    >
        <path
            fill="currentColor"
            d="M153.76 380.65h79.61v79.61h-79.61Z M153.76 472.20h79.61v79.61h-79.61Z M153.76 563.75h79.61v79.61h-79.61Z M312.98 197.55h79.61v79.61h-79.61Z M312.98 289.10h79.61v79.61h-79.61Z M312.98 380.65h79.61v79.61h-79.61Z M312.98 472.20h79.61v79.61h-79.61Z M312.98 563.75h79.61v79.61h-79.61Z M312.98 655.29h79.61v79.61h-79.61Z M312.98 746.84h79.61v79.61h-79.61Z M472.20 289.10h79.61v79.61h-79.61Z M472.20 380.65h79.61v79.61h-79.61Z M472.20 472.20h79.61v79.61h-79.61Z M472.20 563.75h79.61v79.61h-79.61Z M472.20 655.29h79.61v79.61h-79.61Z M631.41 106.00h79.61v79.61h-79.61Z M631.41 197.55h79.61v79.61h-79.61Z M631.41 289.10h79.61v79.61h-79.61Z M631.41 380.65h79.61v79.61h-79.61Z M631.41 472.20h79.61v79.61h-79.61Z M631.41 563.75h79.61v79.61h-79.61Z M631.41 655.29h79.61v79.61h-79.61Z M631.41 746.84h79.61v79.61h-79.61Z M631.41 838.39h79.61v79.61h-79.61Z M790.63 334.87h79.61v79.61h-79.61Z M790.63 426.42h79.61v79.61h-79.61Z M790.63 517.97h79.61v79.61h-79.61Z M790.63 609.52h79.61v79.61h-79.61Z"
        />
    </svg>
);
