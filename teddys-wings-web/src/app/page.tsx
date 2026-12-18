import Navbar from "@/components/Navbar";
import Hero from "@/components/Hero";
import Ritual from "@/components/Ritual";
import MenuDeck from "@/components/MenuDeck";
import Portal from "@/components/Portal";
import Metrics from "@/components/Metrics";
import Reviews from "@/components/Reviews";
import AppClub from "@/components/AppClub";
import Branches from "@/components/Branches";
import Footer from "@/components/Footer";

export default function Home() {
  return (
    <>
      <Navbar />
      <main id="main">
        <Hero />
        <Ritual />
        <MenuDeck />
        <Portal />
        <Metrics />
        <Reviews />
        <AppClub />
        <Branches />
      </main>
      <Footer />
    </>
  );
}
