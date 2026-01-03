export const HeroGradient = () => {
  return (
    <div className="absolute inset-0 -z-10 overflow-hidden">
      {/* Dark base */}
      <div className="absolute inset-0 bg-background" />
      
      {/* Subtle green gradient - very soft */}
      <div 
        className="absolute inset-0"
        style={{
          background: `
            radial-gradient(ellipse 80% 60% at 20% 10%, hsl(142 76% 45% / 0.15) 0%, transparent 50%),
            radial-gradient(ellipse 60% 50% at 80% 20%, hsl(160 84% 39% / 0.12) 0%, transparent 45%),
            radial-gradient(ellipse 50% 40% at 50% 80%, hsl(142 76% 45% / 0.08) 0%, transparent 40%)
          `,
        }}
      />
      
      {/* Animated subtle overlay */}
      <div 
        className="absolute inset-0 animate-blob opacity-60"
        style={{
          background: 'radial-gradient(ellipse 40% 30% at 30% 20%, hsl(142 76% 45% / 0.1) 0%, transparent 50%)',
        }}
      />
      <div 
        className="absolute inset-0 animate-blob opacity-50"
        style={{
          background: 'radial-gradient(ellipse 35% 25% at 70% 30%, hsl(160 84% 39% / 0.08) 0%, transparent 50%)',
          animationDelay: '-6s',
        }}
      />

      {/* Fade to background at the bottom */}
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-background to-transparent" />
    </div>
  );
};
