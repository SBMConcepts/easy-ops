import TopNavBar from '../components/TopNavBar'
import Hero from './Hero'
import Features from './Features'
import HowItWorks from './HowItWorks'
import Benefits from './Benefits'
import CTASection from './CTASection'
import Footer from '../components/Footer'
import PricingSection from '../components/PricingSection'
import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

const Index = () => {
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    const scrollTo = (location.state as { scrollTo?: string } | null)?.scrollTo
    if (!scrollTo) return

    const timeout = window.setTimeout(() => {
      const section = document.getElementById(scrollTo)
      if (!section) return
      const navbarHeight =
        document.querySelector('.top-navbar-header')?.getBoundingClientRect().height ?? 64
      const sectionTop = section.getBoundingClientRect().top + window.scrollY
      window.scrollTo({ top: sectionTop - navbarHeight, behavior: 'smooth' })
      navigate(location.pathname, { replace: true, state: null })
    }, 100)

    return () => window.clearTimeout(timeout)
  }, [location.pathname, location.state, navigate])

  return (
    <>
      <TopNavBar />
      <Hero />
      <Features />
      <HowItWorks />
      <Benefits />
      <PricingSection onConfirmPlan={(plan) => navigate(`/register?plan=${plan}`)} />
      <CTASection />
      <Footer />
    </>
  )
}

export default Index
