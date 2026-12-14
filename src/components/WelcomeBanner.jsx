import { HillsStrip } from './Farm'

const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

// forest banner at the top of each overview page
export default function WelcomeBanner({ name, line, children, image = '/media/farm-collection.webp' }) {
  return (
    <section className="furrows gloss relative mb-8 animate-rise overflow-hidden rounded-[24px] bg-forest-deep px-6 py-7 text-cream shadow-[inset_0_3px_0_#e2a93b] sm:px-8">
      {image && <img src={image} alt="" aria-hidden className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-[42%] object-cover opacity-35 [mask-image:linear-gradient(to_left,black,transparent)] md:block" />}
      <HillsStrip className="pointer-events-none absolute bottom-0 right-0 hidden h-full sm:block w-[60%] max-w-[460px] opacity-90" />
      <div className="relative max-w-[560px]">
        <p className="flex items-center gap-2 text-[14px] text-cream/70"><span className="g-dots" aria-hidden><i /><i /><i /><i /></span>{greeting()}{name ? `, ${name}` : ''}</p>
        <h1 className="display mt-1 text-[30px] sm:text-[36px]">{line}</h1>
        {children && <div className="mt-5 flex flex-wrap gap-2">{children}</div>}
      </div>
    </section>
  )
}
