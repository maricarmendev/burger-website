'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'

import styles from './Hero.module.css'
import { phrases } from './phrases'
import { createHeroScene } from './scene'

// Ancho de «BURGUESÍA» en League Gothic a 100px.
const NAME_WIDTH = 306.2

export function Hero() {
  const sectionRef = useRef<HTMLElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const imageRef = useRef<HTMLImageElement>(null)
  const nameRef = useRef<HTMLHeadingElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sceneRef = useRef<null | ReturnType<typeof createHeroScene>>(null)
  const [phrase, setPhrase] = useState<null | number>(0)
  const [stop, setStop] = useState(0)

  useEffect(() => {
    const scene = createHeroScene({
      canvas: canvasRef.current!,
      image: imageRef.current!,
      name: nameRef.current!,
      nameWidth: NAME_WIDTH,
      onPhraseChange: setPhrase,
      onStopChange: setStop,
      section: sectionRef.current!,
      stage: stageRef.current!,
    })
    sceneRef.current = scene

    return () => scene.destroy()
  }, [])

  return (
    <section className={styles.hero} id="inicio" ref={sectionRef}>
      <div className={styles.stage} ref={stageRef}>
        <Image
          alt=""
          className={styles.image}
          height={1152}
          preload
          ref={imageRef}
          sizes="(max-width: 899px) 190vw, 122vw"
          src="/hero/stills/0.webp"
          width={2016}
        />
        <h1 className={styles.name} ref={nameRef}>
          <svg
            aria-label="Burguesía"
            preserveAspectRatio="none"
            role="img"
            viewBox={`0 0 ${NAME_WIDTH} 100`}
          >
            <text lengthAdjust="spacingAndGlyphs" textLength={NAME_WIDTH} y="88">
              BURGUESÍA
            </text>
          </svg>
        </h1>
        <canvas aria-hidden="true" className={styles.canvas} ref={canvasRef} />

        {phrases.map(({ hasCta, text }, i) => (
          <div
            className={`${styles.phrase} ${i === 0 ? styles.opening : styles.middle} ${
              i === phrase ? styles.active : ''
            }`}
            inert={i !== phrase}
            key={text}
          >
            <p className={styles.text}>{text}</p>
            {hasCta && (
              <Link className={styles.cta} href="/#reservar">
                Reservar mesa
              </Link>
            )}
          </div>
        ))}

        <div aria-label="Frases" className={styles.guide} role="group">
          {phrases.map(({ text }, i) => (
            <button
              aria-current={i === stop ? 'step' : undefined}
              aria-label={`Frase ${i + 1} de ${phrases.length}`}
              className={styles.mark}
              key={text}
              onClick={() => sceneRef.current?.goTo(i)}
              type="button"
            />
          ))}
        </div>
      </div>
    </section>
  )
}
