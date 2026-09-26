import { createFileRoute } from "@tanstack/react-router";
import { Globe, Instagram, MessageCircle } from "lucide-react";
import logoAsset from "@/assets/logo-memoria.png.asset.json";
import heroSala from "@/assets/hero-sala.jpg";
import prateleira from "@/assets/prateleira.jpg";
import printLitoral from "@/assets/print-litoral.jpg";
import printDeserto from "@/assets/print-deserto.jpg";
import printVaso from "@/assets/print-vaso.jpg";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Memoria Print — A luz do nordeste, na tua parede" },
      {
        name: "description",
        content:
          "Prints decorativos nascidos de memórias: a luz do litoral nordestino, o deserto, o artesanal. Não vendemos quadros. Vendemos o sentimento de chegar a casa.",
      },
      { property: "og:title", content: "Memoria Print — A luz do nordeste, na tua parede" },
      {
        property: "og:description",
        content:
          "Prints decorativos nascidos de memórias: a luz do litoral nordestino, o deserto, o artesanal. Não vendemos quadros. Vendemos o sentimento de chegar a casa.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

/* ---------- Contacto: encomendas via WhatsApp ---------- */

const WHATSAPP_NUMBER = "351926855686";

function whatsappUrl(mensagem: string) {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(mensagem)}`;
}

const WHATSAPP_URL = whatsappUrl("Olá! Gostava de saber mais sobre os prints da Memoria Print.");
const WHATSAPP_URL_AUTORAL = whatsappUrl(
  "Olá! Gostava de saber mais sobre os prints autorais da Memoria Print.",
);
const WHATSAPP_URL_PERSONALIZADO = whatsappUrl(
  "Olá! Quero encomendar um print personalizado com a minha memória.",
);
const INSTAGRAM_URL = "https://www.instagram.com/memoriaprint_/";
const SITE_URL = "https://memoriaprint.pt";

/* ---------- Doodles: o vocabulário visual da marca ---------- */

function DoodleWave({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M3 14 C 14 4, 26 22, 40 12 S 66 4, 80 14 S 106 20, 117 10"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

function DoodleStar({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M12 2.5 L14 9.5 L21 12 L14 14.5 L12 21.5 L10 14.5 L3 12 L10 9.5 Z"
        fill="currentColor"
      />
    </svg>
  );
}

function DoodleSun({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <path
        d="M24 24c1.6-1.4 3.6.4 2.8 2.2-1 2.2-4.2 1.8-5.2-.4-1.3-3 1.4-6 4.7-5.4 3.9.7 5.2 5.4 2.8 8.4-2.9 3.6-8.7 2.8-11-1.2-2.7-4.8.6-10.6 6.1-11.2"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
        <line
          key={a}
          x1="24"
          y1="6"
          x2="24"
          y2="11"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          transform={`rotate(${a} 24 24)`}
        />
      ))}
    </svg>
  );
}

function DoodleCactus({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <path
        d="M24 42V12 M24 26c-6 0-9-3-9-8 M24 30c6 0 9-3 9-8 M20 42h8"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path d="M20 17v2 M28 21v2" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

function DoodleVase({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <path
        d="M19 6h10l-1.4 4.6c4 1.8 5.9 5.2 5.9 9.9 0 6.5-4 10.5-9.5 10.5S13.5 27 13.5 20.5c0-4.7 1.9-8.1 5.9-9.9L19 6Z"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M18 20c2-1.6 4-1.6 6 0s4 1.6 6 0"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function DoodleLeaf({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <path d="M14 42C16 28 24 14 38 8" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <path
        d="M22 28c-4-1-7-4-8-8 4 0 7 2 8 6 M26 20c-1-4 0-8 2-11 2 3 2 7 0 10 M30 16c3-2 7-2 10 0-2 3-6 4-10 3"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function DoodleDots({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      {[
        [8, 12],
        [24, 8],
        [40, 14],
        [14, 26],
        [32, 24],
        [22, 38],
        [38, 36],
      ].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="2.6" fill="currentColor" />
      ))}
    </svg>
  );
}

/* ---------- Conteúdo ---------- */

const colecoes = [
  {
    img: printLitoral,
    alt: "Print com sol espiral amarelo, onda azul, estrela e folha de palmeira sobre papel areia",
    titulo: "O Litoral",
    texto:
      "A luz intensa, as cores vivas e a vida que acontece devagar perto do mar. A origem de tudo.",
    nota: "a luz das cinco da tarde",
    cor: "text-azul",
  },
  {
    img: printDeserto,
    alt: "Print com cacto verde, sol terracota no horizonte e estrelas sobre papel areia",
    titulo: "O Deserto e a Caatinga",
    texto: "Calma. Silêncio. A beleza do que é árido e resistente. Menos pode ser imenso.",
    nota: "menos pode ser imenso",
    cor: "text-cacto",
  },
  {
    img: printVaso,
    alt: "Print com três vasos de cerâmica em argila e terracota com folha verde sobre papel areia",
    titulo: "O Artesanal",
    texto: "A imperfeição do feito à mão, transformada em cultura visual com acabamento moderno.",
    nota: "feito devagar, feito para ficar",
    cor: "text-argila",
  },
];

const passosPersonalizado = [
  {
    icone: DoodleSun,
    numero: "01",
    titulo: "Conta-nos a tua memória",
    texto: "Uma foto, um lugar, uma sensação — o que for mais teu.",
  },
  {
    icone: DoodleVase,
    numero: "02",
    titulo: "Nós traduzimo-la",
    texto: "A curadoria da Memoria Print transforma isso em traço, cor e composição.",
  },
  {
    icone: DoodleLeaf,
    numero: "03",
    titulo: "Chega à tua parede",
    texto: "O teu print, feito à tua medida, pronto para pertencer.",
  },
];

const valores = [
  {
    icone: DoodleSun,
    titulo: "Memória como matéria-prima",
    texto: "Nada nasce de tendências. Cada peça nasce de um lugar real, de algo sentido.",
    cor: "text-amarelo",
  },
  {
    icone: DoodleLeaf,
    titulo: "Minimalismo afetivo",
    texto: "Menos elementos, mais sentimento. O que fica, pesa mais.",
    cor: "text-cacto",
  },
  {
    icone: DoodleWave,
    titulo: "Slow living",
    texto: "Contra a decoração descartável. Feito para durar — visual, emocional e fisicamente.",
    cor: "text-azul",
  },
];

function Index() {
  return (
    <div className="min-h-screen bg-areia text-tinta">
      {/* Navegação */}
      <header className="sticky top-0 z-50 border-b border-borda/70 bg-areia/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <a href="#" className="flex items-center">
            <img src={logoAsset.url} alt="Memoria Print" className="h-14 w-auto" />
          </a>
          <nav className="hidden items-center gap-8 text-sm font-medium text-tinta-suave md:flex">
            <a href="#colecoes" className="transition-colors hover:text-terracota">
              Coleções
            </a>
            <a href="#personalizado" className="transition-colors hover:text-terracota">
              Personalizado
            </a>
            <a href="#valores" className="transition-colors hover:text-terracota">
              A marca
            </a>
            <a href="#historia" className="transition-colors hover:text-terracota">
              A história
            </a>
          </nav>
          <a
            href="#caminhos"
            className="rounded-full bg-terracota px-5 py-2.5 text-sm font-semibold text-areia transition-colors hover:bg-terracota-escura"
          >
            Ver prints
          </a>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <DoodleDots className="pointer-events-none absolute left-[6%] top-24 hidden w-14 text-terracota/60 lg:block" />
        <DoodleStar className="pointer-events-none absolute right-[8%] top-16 hidden w-8 text-amarelo lg:block" />
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-6 pb-24 pt-16 lg:grid-cols-[1.05fr_1fr] lg:pb-32 lg:pt-24">
          <div>
            <p className="font-hand text-2xl text-terracota">arte nascida de memórias</p>
            <h1 className="mt-4 font-display text-5xl leading-[1.08] font-semibold tracking-tight text-tinta sm:text-6xl">
              A luz do nordeste,
              <br />
              na parede da{" "}
              <em className="text-terracota not-italic underline decoration-amarelo decoration-wavy decoration-2 underline-offset-8">
                tua sala
              </em>
              .
            </h1>
            <p className="mt-7 max-w-md text-lg leading-relaxed text-tinta-suave">
              A Memoria Print transforma memórias, lugares e sensações em arte para a tua parede.
              Não para decorar.
            </p>
            <p className="mt-1 font-display text-xl italic text-tinta">Para pertencer.</p>
            <div className="mt-10 flex flex-wrap items-center gap-5">
              <a
                href="#caminhos"
                className="rounded-full bg-terracota px-8 py-3.5 text-base font-semibold text-areia transition-colors hover:bg-terracota-escura"
              >
                Escolher a minha memória
              </a>
              <a
                href="#historia"
                className="text-base font-medium text-tinta underline decoration-argila decoration-2 underline-offset-4 transition-colors hover:text-terracota"
              >
                Conhecer a história
              </a>
            </div>
          </div>
          <div className="relative">
            <DoodleWave className="absolute -left-8 -top-6 w-20 rotate-[-8deg] text-azul" />
            <div className="overflow-hidden rounded-[2.5rem] rounded-tr-[6rem] shadow-[0_30px_60px_-25px] shadow-argila/40">
              <img
                src={heroSala}
                alt="Sala quente e habitada com prints da Memoria Print na parede, em luz natural de fim de tarde"
                width={1600}
                height={912}
                className="h-full w-full object-cover"
              />
            </div>
            <p className="font-hand absolute -bottom-7 right-6 rotate-[-2deg] text-2xl text-terracota">
              chega a casa
            </p>
          </div>
        </div>
      </section>

      {/* Manifesto */}
      <section className="bg-terracota px-6 py-20 text-areia">
        <div className="mx-auto max-w-4xl text-center">
          <DoodleWave className="mx-auto w-24 text-areia/70" />
          <p className="mt-8 font-display text-3xl leading-snug font-medium sm:text-4xl md:text-[2.75rem]">
            Não vendemos quadros.
            <br />
            Vendemos o sentimento de chegar a casa.
          </p>
          <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-areia/85">
            Cada print nasce de uma memória, de um lugar, de uma sensação que merecia não ser
            esquecida. Escolhido com intenção. Feito para ficar.
          </p>
        </div>
      </section>

      {/* Dois caminhos */}
      <section id="caminhos" className="scroll-mt-24 bg-areia-clara px-6 py-24 lg:py-32">
        <div className="mx-auto max-w-6xl">
          <div className="max-w-2xl">
            <p className="font-hand text-2xl text-terracota">dois caminhos, uma memória</p>
            <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight text-tinta sm:text-5xl">
              Como queres que a tua parede fale?
            </h2>
          </div>
          <div className="mt-14 grid gap-8 md:grid-cols-2">
            <div className="paper-grain relative rounded-[2rem] rounded-bl-[3rem] border border-borda bg-areia p-8 shadow-[6px_8px_0_0] shadow-argila/25 sm:-rotate-1">
              <DoodleVase className="w-11 text-argila" />
              <p className="font-hand mt-4 text-xl text-argila">prints autorais</p>
              <h3 className="mt-2 font-display text-2xl font-semibold text-tinta">
                Escolhe uma das nossas coleções.
              </h3>
              <p className="mt-3 leading-relaxed text-tinta-suave">
                Três territórios já traduzidos em traço e cor — o litoral, o deserto, o
                artesanal. Prontos para escolher, prontos para ficar.
              </p>
              <a
                href="#colecoes"
                className="mt-6 inline-block rounded-full bg-terracota px-6 py-2.5 text-sm font-semibold text-areia transition-colors hover:bg-terracota-escura"
              >
                Ver a coleção
              </a>
            </div>
            <div className="paper-grain relative rounded-[2rem] rounded-tr-[3rem] border border-borda bg-areia p-8 shadow-[6px_8px_0_0] shadow-azul/20 sm:rotate-1">
              <DoodleWave className="w-11 text-azul" />
              <p className="font-hand mt-4 text-xl text-azul">prints personalizados</p>
              <h3 className="mt-2 font-display text-2xl font-semibold text-tinta">
                Ou traz a tua própria memória.
              </h3>
              <p className="mt-3 leading-relaxed text-tinta-suave">
                Uma foto, um lugar, uma sensação que só é tua. Nós traduzimo-la para a
                linguagem da Memoria Print.
              </p>
              <a
                href="#personalizado"
                className="mt-6 inline-block rounded-full bg-terracota px-6 py-2.5 text-sm font-semibold text-areia transition-colors hover:bg-terracota-escura"
              >
                Pedir o meu print
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Coleções autorais */}
      <section id="colecoes" className="scroll-mt-24 px-6 py-24 lg:py-32">
        <div className="mx-auto max-w-6xl">
          <div className="max-w-2xl">
            <p className="font-hand text-2xl text-terracota">coleções autorais</p>
            <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight text-tinta sm:text-5xl">
              Cada print nasce de um lugar.
            </h2>
            <p className="mt-5 text-lg leading-relaxed text-tinta-suave">
              Três territórios inspiram cada peça — e traduzem a luz, o silêncio e o calor do
              nordeste brasileiro. Já prontos, à espera da tua parede.
            </p>
          </div>
          <div className="mt-14 grid gap-10 sm:grid-cols-2 lg:grid-cols-3">
            {colecoes.map((c, i) => (
              <article
                key={c.titulo}
                className={`group ${i % 2 === 0 ? "sm:-rotate-1" : "sm:rotate-1"}`}
              >
                <div className="paper-grain relative rounded-[1.75rem] border border-borda bg-areia-clara p-4 shadow-[6px_8px_0_0] shadow-argila/25 transition-transform duration-300 group-hover:-translate-y-1.5">
                  <div className="overflow-hidden rounded-2xl">
                    <img
                      src={c.img}
                      alt={c.alt}
                      width={768}
                      height={960}
                      loading="lazy"
                      className="aspect-[4/5] w-full object-cover"
                    />
                  </div>
                </div>
                <h3 className="mt-6 font-display text-2xl font-semibold text-tinta">{c.titulo}</h3>
                <p className="mt-2 leading-relaxed text-tinta-suave">{c.texto}</p>
                <p className={`font-hand mt-3 text-xl ${c.cor}`}>{c.nota}</p>
                <a
                  href={whatsappUrl(`Olá! Quero saber mais sobre o print "${c.titulo}".`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-block text-sm font-semibold text-terracota underline decoration-amarelo decoration-2 underline-offset-4 transition-colors hover:text-terracota-escura"
                >
                  Quero este print
                </a>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Como nasce um print personalizado */}
      <section
        id="personalizado"
        className="scroll-mt-24 border-t border-borda/70 px-6 py-24 lg:py-32"
      >
        <div className="mx-auto max-w-6xl">
          <div className="max-w-2xl">
            <p className="font-hand text-2xl text-azul">prints personalizados</p>
            <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight text-tinta sm:text-5xl">
              Como nasce um print personalizado.
            </h2>
            <p className="mt-5 text-lg leading-relaxed text-tinta-suave">
              Não é um configurador. É uma conversa — sobre o lugar, a memória ou a sensação
              que queres na parede.
            </p>
          </div>
          <div className="mt-14 grid gap-12 sm:grid-cols-3">
            {passosPersonalizado.map((p) => (
              <div key={p.titulo} className="relative">
                <p className="font-hand text-3xl text-terracota">{p.numero}</p>
                <p.icone className="mt-2 w-10 text-cacto" />
                <h3 className="mt-4 font-display text-xl font-semibold text-tinta">{p.titulo}</h3>
                <p className="mt-2 leading-relaxed text-tinta-suave">{p.texto}</p>
              </div>
            ))}
          </div>
          <div className="mt-14 text-center">
            <a
              href={WHATSAPP_URL_PERSONALIZADO}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block rounded-full bg-terracota px-8 py-3.5 text-base font-semibold text-areia transition-colors hover:bg-terracota-escura"
            >
              Pedir o meu print personalizado
            </a>
          </div>
        </div>
      </section>

      {/* Valores */}
      <section id="valores" className="scroll-mt-24 bg-areia-clara px-6 py-24">
        <div className="mx-auto max-w-6xl">
          <div className="max-w-2xl">
            <p className="font-hand text-2xl text-terracota">a marca</p>
            <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight text-tinta sm:text-5xl">
              Escolher o que está nas tuas paredes é escolher o que queres lembrar.
            </h2>
          </div>
          <div className="mt-14 grid gap-12 md:grid-cols-3">
            {valores.map((v) => (
              <div key={v.titulo}>
                <v.icone className={`w-12 ${v.cor}`} />
                <h3 className="mt-5 font-display text-xl font-semibold text-tinta">{v.titulo}</h3>
                <p className="mt-2 leading-relaxed text-tinta-suave">{v.texto}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* História */}
      <section id="historia" className="scroll-mt-24 px-6 py-24 lg:py-32">
        <div className="mx-auto grid max-w-6xl items-center gap-14 lg:grid-cols-2">
          <div className="relative order-2 lg:order-1">
            <DoodleCactus className="absolute -right-6 -top-8 w-12 rotate-6 text-cacto" />
            <div className="overflow-hidden rounded-[2.5rem] rounded-bl-[6rem] shadow-[0_30px_60px_-25px] shadow-argila/40">
              <img
                src={prateleira}
                alt="Prateleira de madeira com prints apoiados, cerâmicas artesanais e livros, em luz quente de janela"
                width={1200}
                height={912}
                loading="lazy"
                className="h-full w-full object-cover"
              />
            </div>
            <p className="font-hand absolute -bottom-7 left-6 rotate-[-2deg] text-2xl text-azul">
              paredes que dizem algo verdadeiro
            </p>
          </div>
          <div className="order-1 lg:order-2">
            <p className="font-hand text-2xl text-terracota">a nossa história</p>
            <h2 className="mt-3 font-display text-4xl leading-tight font-semibold tracking-tight text-tinta sm:text-[2.6rem]">
              Nasceu de uma vontade simples: a de não deixar escapar certas sensações.
            </h2>
            <p className="mt-6 leading-relaxed text-tinta-suave">
              Há momentos que a fotografia não consegue guardar. A luz da tarde numa praia do
              nordeste. O cheiro do sal misturado com terra quente. O silêncio colorido de uma
              feira de artesanato.
            </p>
            <p className="mt-4 leading-relaxed text-tinta-suave">
              A Memoria Print nasceu para transformar esses momentos em arte. Não para os
              reproduzir — mas para os eternizar numa linguagem que qualquer pessoa, em qualquer
              casa do mundo, possa sentir na parede.
            </p>
          </div>
        </div>
      </section>

      {/* Citação */}
      <section className="px-6 pb-24">
        <div className="mx-auto max-w-3xl text-center">
          <DoodleStar className="mx-auto w-7 text-amarelo" />
          <p className="font-hand mt-6 text-3xl leading-snug text-argila sm:text-4xl">
            "Cada parede tem uma história à espera de ser contada."
          </p>
        </div>
      </section>

      {/* Convite final */}
      <section className="px-6 pb-24">
        <div className="relative mx-auto max-w-5xl overflow-hidden rounded-[2.5rem] bg-terracota px-8 py-20 text-center text-areia">
          <DoodleDots className="pointer-events-none absolute left-8 top-8 w-12 text-areia/40" />
          <DoodleDots className="pointer-events-none absolute bottom-8 right-8 w-12 text-areia/40" />
          <DoodleSun className="mx-auto w-14 text-amarelo" />
          <h2 className="mt-8 font-display text-4xl leading-tight font-semibold sm:text-5xl">
            Há uma memória à espera
            <br />
            de ganhar moldura.
          </h2>
          <p className="mx-auto mt-5 max-w-md text-areia/85">
            Uma das nossas coleções, ou a tua própria memória — a escolha é tua.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
            <a
              href={WHATSAPP_URL_AUTORAL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block rounded-full bg-areia px-8 py-3.5 text-base font-semibold text-terracota transition-colors hover:bg-areia-clara"
            >
              Ver os prints autorais
            </a>
            <a
              href={WHATSAPP_URL_PERSONALIZADO}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block rounded-full border-2 border-areia px-8 py-3.5 text-base font-semibold text-areia transition-colors hover:bg-areia/10"
            >
              Pedir um print personalizado
            </a>
          </div>
        </div>
      </section>

      {/* Rodapé */}
      <footer className="border-t border-borda px-6 py-14">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-8 text-center md:flex-row md:justify-between md:text-left">
          <div>
            <img src={logoAsset.url} alt="Memoria Print" className="mx-auto h-16 w-auto md:mx-0" />
            <p className="mt-3 text-sm text-tinta-suave">
              Arte mural nascida de memórias. Feita com intenção.
            </p>
          </div>
          <nav className="flex flex-wrap items-center justify-center gap-6 text-sm font-medium text-tinta-suave">
            <a href="#colecoes" className="transition-colors hover:text-terracota">
              Coleções
            </a>
            <a href="#personalizado" className="transition-colors hover:text-terracota">
              Personalizado
            </a>
            <a href="#valores" className="transition-colors hover:text-terracota">
              A marca
            </a>
            <a href="#historia" className="transition-colors hover:text-terracota">
              A história
            </a>
          </nav>
          <div className="flex flex-col items-center gap-2 text-sm font-medium text-tinta-suave md:items-end">
            <a
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 transition-colors hover:text-terracota"
            >
              <Instagram className="h-4 w-4" aria-hidden="true" />
              @memoriaprint_
            </a>
            <a
              href={SITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 transition-colors hover:text-terracota"
            >
              <Globe className="h-4 w-4" aria-hidden="true" />
              memoriaprint.pt
            </a>
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 transition-colors hover:text-terracota"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              +351 926 855 686
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
