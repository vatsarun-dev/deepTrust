import Hero from "../components/Hero.tsx";
import FakeNewsSection from "../components/FakeNewsSection.tsx";
import ControlSection from "../components/ControlSection.tsx";
import RealitySection from "../components/RealitySection.tsx";
import SolutionSection from "../components/SolutionSection.tsx";
import CheckSection from "../components/CheckSection.tsx";
import ComplaintSection from "../components/ComplaintSection.tsx";
import TrendingFakeSection from "../components/TrendingFakeSection.tsx";
import SimulatorSection from "../components/SimulatorSection.tsx";
import ReputationProtectorSection from "../components/ReputationProtectorSection.tsx";

function Home() {
  return (
    <main>
      <Hero />
      <FakeNewsSection />
      <ControlSection />
      <RealitySection />
      <SolutionSection />
      <TrendingFakeSection />
      <CheckSection />
      <SimulatorSection />
      <ReputationProtectorSection />
      <ComplaintSection />
    </main>
  );
}

export default Home;
