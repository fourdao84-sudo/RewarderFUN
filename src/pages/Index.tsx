import { Navbar } from "@/components/layout/Navbar";
import { TrendingBanner } from "@/components/layout/TrendingBanner";
import { HeroSection } from "@/components/home/HeroSection";
import { FlywheelsSection } from "@/components/home/FlywheelsSection";
import { HowItWorksSection } from "@/components/home/HowItWorksSection";
import { TokenShowcase } from "@/components/home/TokenShowcase";
import { Footer } from "@/components/layout/Footer";
import FloatingDocsButton from "@/components/FloatingDocsButton";

const Index = () => {
  return (
    <div className="min-h-screen">
      {/* Top Navbar */}
      <Navbar />
      
      {/* Trending Banner (below navbar) */}
      <TrendingBanner />

      {/* Main Content */}
      <main className="pt-24 sm:pt-28 md:pt-32">
        <HeroSection />
        <FlywheelsSection />
        <HowItWorksSection />
        <TokenShowcase />
        <Footer />
      </main>

      {/* Floating Docs Button */}
      <FloatingDocsButton />
    </div>
  );
};

export default Index;
