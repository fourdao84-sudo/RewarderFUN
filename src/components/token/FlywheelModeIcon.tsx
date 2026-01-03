import { ReactNode } from "react";

export type FlywheelModeType = "reflections" | "diamond_hands" | "decay_reflections" | "loyalty" | "reentry_penalty";

interface FlywheelModeIconProps {
  mode: FlywheelModeType;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const modeConfig: Record<FlywheelModeType, {
  icon: ReactNode;
  bgGradient: string;
  borderColor: string;
  glowColor: string;
}> = {
  reflections: {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="w-full h-full">
        <path 
          d="M12 4L4 8L12 12L20 8L12 4Z" 
          stroke="currentColor" 
          strokeWidth="1.5" 
          strokeLinecap="round" 
          strokeLinejoin="round"
        />
        <path 
          d="M4 12L12 16L20 12" 
          stroke="currentColor" 
          strokeWidth="1.5" 
          strokeLinecap="round" 
          strokeLinejoin="round"
        />
        <path 
          d="M4 16L12 20L20 16" 
          stroke="currentColor" 
          strokeWidth="1.5" 
          strokeLinecap="round" 
          strokeLinejoin="round"
        />
      </svg>
    ),
    bgGradient: "from-yellow-500/20 to-amber-600/10",
    borderColor: "border-yellow-500/40",
    glowColor: "shadow-yellow-500/20",
  },
  diamond_hands: {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="w-full h-full">
        <path 
          d="M12 2L2 9L12 22L22 9L12 2Z" 
          stroke="currentColor" 
          strokeWidth="1.5" 
          strokeLinecap="round" 
          strokeLinejoin="round"
        />
        <path 
          d="M2 9H22" 
          stroke="currentColor" 
          strokeWidth="1.5" 
          strokeLinecap="round"
        />
        <path 
          d="M8 9L12 2L16 9" 
          stroke="currentColor" 
          strokeWidth="1.5" 
          strokeLinecap="round" 
          strokeLinejoin="round"
        />
        <path 
          d="M8 9L12 22L16 9" 
          stroke="currentColor" 
          strokeWidth="1.5" 
          strokeLinecap="round" 
          strokeLinejoin="round"
        />
      </svg>
    ),
    bgGradient: "from-cyan-500/20 to-blue-600/10",
    borderColor: "border-cyan-500/40",
    glowColor: "shadow-cyan-500/20",
  },
  decay_reflections: {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="w-full h-full">
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5" />
        <path 
          d="M12 7V12L15 15" 
          stroke="currentColor" 
          strokeWidth="1.5" 
          strokeLinecap="round" 
          strokeLinejoin="round"
        />
        <path 
          d="M16.5 4.5L19 2M7.5 4.5L5 2" 
          stroke="currentColor" 
          strokeWidth="1.5" 
          strokeLinecap="round"
        />
      </svg>
    ),
    bgGradient: "from-orange-500/20 to-red-600/10",
    borderColor: "border-orange-500/40",
    glowColor: "shadow-orange-500/20",
  },
  loyalty: {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="w-full h-full">
        <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="12" cy="12" r="7" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 2" />
        <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.5" />
        <path 
          d="M12 2V5M12 19V22M2 12H5M19 12H22" 
          stroke="currentColor" 
          strokeWidth="1.5" 
          strokeLinecap="round"
        />
      </svg>
    ),
    bgGradient: "from-blue-500/20 to-indigo-600/10",
    borderColor: "border-blue-500/40",
    glowColor: "shadow-blue-500/20",
  },
  reentry_penalty: {
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="w-full h-full">
        <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="1.5" />
        <path 
          d="M6 6L18 18" 
          stroke="currentColor" 
          strokeWidth="2" 
          strokeLinecap="round"
        />
      </svg>
    ),
    bgGradient: "from-red-500/20 to-rose-600/10",
    borderColor: "border-red-500/40",
    glowColor: "shadow-red-500/20",
  },
};

const sizeClasses = {
  sm: "w-8 h-8 p-1.5",
  md: "w-10 h-10 p-2",
  lg: "w-12 h-12 p-2.5",
};

const textColors: Record<FlywheelModeType, string> = {
  reflections: "text-yellow-400",
  diamond_hands: "text-cyan-400",
  decay_reflections: "text-orange-400",
  loyalty: "text-blue-400",
  reentry_penalty: "text-red-400",
};

export const FlywheelModeIcon = ({ mode, size = "md", className = "" }: FlywheelModeIconProps) => {
  const config = modeConfig[mode];
  
  return (
    <div 
      className={`
        ${sizeClasses[size]}
        ${textColors[mode]}
        rounded-xl
        bg-gradient-to-br ${config.bgGradient}
        border ${config.borderColor}
        shadow-lg ${config.glowColor}
        flex items-center justify-center
        transition-all duration-300
        hover:scale-105 hover:shadow-xl
        ${className}
      `}
    >
      {config.icon}
    </div>
  );
};

export const getFlywheelModeInfo = (mode: FlywheelModeType) => {
  const info: Record<FlywheelModeType, { name: string; description: string; color: string; bgColor: string }> = {
    reflections: { 
      name: "Reflections", 
      description: "Proportional to holdings", 
      color: "text-yellow-400",
      bgColor: "bg-yellow-500/20"
    },
    diamond_hands: { 
      name: "Diamond Hands", 
      description: "Zero sells only", 
      color: "text-cyan-400",
      bgColor: "bg-cyan-500/20"
    },
    decay_reflections: { 
      name: "Decay", 
      description: "Grows over time", 
      color: "text-orange-400",
      bgColor: "bg-orange-500/20"
    },
    loyalty: { 
      name: "Loyalty", 
      description: "Min hold days", 
      color: "text-blue-400",
      bgColor: "bg-blue-500/20"
    },
    reentry_penalty: { 
      name: "Re-Entry", 
      description: "Penalize flippers", 
      color: "text-red-400",
      bgColor: "bg-red-500/20"
    },
  };
  
  return info[mode];
};
