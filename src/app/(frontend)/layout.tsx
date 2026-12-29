import { Instrument_Sans, League_Gothic } from 'next/font/google'
import React from 'react'

import { Navbar } from '@/components/Navbar'
import './styles.css'

const instrumentSans = Instrument_Sans({
  subsets: ['latin'],
  variable: '--font-instrument-sans',
})

const leagueGothic = League_Gothic({
  subsets: ['latin'],
  variable: '--font-league-gothic',
})

export const metadata = {
  description: 'Burguesía, restaurante de hamburguesas. Consulta la carta y reserva tu mesa.',
  title: 'Burguesía',
}

export default async function RootLayout(props: { children: React.ReactNode }) {
  const { children } = props

  return (
    <html className={`${instrumentSans.variable} ${leagueGothic.variable}`} lang="es-MX">
      <body>
        <Navbar />
        <main>{children}</main>
      </body>
    </html>
  )
}
