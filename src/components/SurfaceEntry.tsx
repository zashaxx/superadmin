import Image from "next/image";
import styles from "./SurfaceEntry.module.css";

export function SurfaceEntry({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  const { entry, brand, panel } = styles;
  return (
    <main className={entry}>
      <header className={brand}>
        <Image src="/favicon.svg" alt="" width={32} height={32} />
        <strong>RESQ Nepal</strong>
      </header>
      <section aria-labelledby="workspace-title" className={panel}>
        <h1 id="workspace-title">{title}</h1>
        <p>{description}</p>
      </section>
    </main>
  );
}
