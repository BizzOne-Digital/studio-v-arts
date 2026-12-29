import { MotionConfig } from "motion/react";
import { Header } from "@/components/site/Header";
import { Footer } from "@/components/site/Footer";
import { ScrollProgress } from "@/components/site/motion";
import { getSettings } from "@/lib/settings";
import { mediaSrc } from "@/lib/media";
import { ClientMotion } from "@/components/site/ClientMotion";
import { IntroSplash } from "@/components/site/IntroSplash";
import { HiringPopup } from "@/components/site/HiringPopup";

export const dynamic = "force-dynamic";

/** Runs before the page paints. A browser refresh (not a normal link click) on any public page sends the visitor back to the home page. The admin panel is a separate layout and is not affected. */
const REFRESH_TO_HOME = 'try{var n=performance.getEntriesByType("navigation")[0];if(n&&n.type==="reload"&&(location.pathname!=="/"||location.search)){location.replace("/")}}catch(e){}';

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const s = await getSettings();
  const logo = s.business.logoUrl || mediaSrc(s.business.logoId || null);
  return (
    <ClientMotion>
      <script dangerouslySetInnerHTML={{ __html: REFRESH_TO_HOME }} />
      <a href="#main" className="skip">Skip to content</a>
      <IntroSplash name={s.business.name} logoSrc={logo} />
      <ScrollProgress />
      <HiringPopup phone={s.business.phone} email={s.business.email} />
      <Header logoSrc={logo} name={s.business.shortName} instagram={s.social.instagram || null} />
      <main id="main" className="relative">{children}</main>
      <Footer s={s} logoSrc={logo} />
    </ClientMotion>
  );
}
