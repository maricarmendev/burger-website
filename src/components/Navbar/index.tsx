'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

import styles from './Navbar.module.css'

const NAV_HEIGHT = 64

const links = [
  { href: '/#carta', label: 'La carta' },
  { href: '/#reservar', label: 'Reservar' },
]

export function Navbar() {
  const [showBrand, setShowBrand] = useState(false)
  const [isSolid, setIsSolid] = useState(false)

  useEffect(() => {
    const update = () => {
      setShowBrand(window.scrollY > window.innerHeight / 2)

      // La carta queda fija justo debajo del navbar antes de desplazarse:
      // el fondo solo se necesita cuando ya empezó a pasar por detrás.
      const menuTop = document.getElementById('carta')?.getBoundingClientRect().top ?? Infinity
      setIsSolid(menuTop <= NAV_HEIGHT - 1)
    }

    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)

    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])

  return (
    <nav aria-label="Principal" className={`${styles.nav} ${isSolid ? styles.solid : ''}`}>
      <Link className={`${styles.brand} ${showBrand ? '' : styles.hidden}`} href="/#inicio">
        Burguesía
      </Link>
      {links.map(({ href, label }) => (
        <Link className={styles.link} href={href} key={href}>
          {label}
        </Link>
      ))}
    </nav>
  )
}
