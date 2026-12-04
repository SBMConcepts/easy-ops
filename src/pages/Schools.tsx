import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  ArrowRight,
  BadgeCheck,
  Bus,
  Check,
  ClipboardCheck,
  FileSpreadsheet,
  GraduationCap,
  Landmark,
  MapPin,
  ScanLine,
  ShieldCheck,
  Trees,
  Users,
  Wallet,
} from 'lucide-react'
import '@/styles/schools.css'
import Navbar from '@/components/TopNavBar'
import Footer from '@/components/Footer'
import SchoolsRoiCalculator from '@/components/schools/SchoolsRoiCalculator'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'

const schoolSystems = ['Ed-admin', 'd6', 'ADAM', 'Edupac', 'Tes Engage']

const boardRows = [
  {
    icon: Trees,
    place: 'Main campus · Grounds',
    detail: '12 of 12 on site',
    status: 'On time',
    tone: 'ok',
  },
  {
    icon: Landmark,
    place: 'Boarding hostel',
    detail: '5 of 6 on site',
    status: '1 late',
    tone: 'warn',
  },
  {
    icon: Bus,
    place: 'Bus 1 · Morning route',
    detail: 'Pre-trip check passed 06:05',
    status: 'On route',
    tone: 'ok',
  },
  {
    icon: Bus,
    place: 'Bus 2 · Morning route',
    detail: 'Driver verified 06:12',
    status: 'On route',
    tone: 'ok',
  },
  {
    icon: MapPin,
    place: 'Sports fields',
    detail: 'Coaches due 14:00',
    status: 'Scheduled',
    tone: 'idle',
  },
] as const

const toneClass = {
  ok: 'schools-status--ok',
  warn: 'schools-status--warn',
  idle: 'schools-status--idle',
}

const yourSystem = [
  'Learner records, marks and report cards',
  'Timetables and educator registers',
  'School fees and parent accounts',
  'Parent communication',
]

const eazyOps = [
  'Clock-in for grounds, cleaning, security, hostel and kitchen staff',
  'Drivers, pre-trip vehicle checks and live vehicle tracking',
  'Weekend sport, hostel duty and overtime, worked out to the BCEA',
  'Incident reports with signatures and a full audit trail',
]

const pillars = [
  {
    icon: Users,
    eyebrow: 'Campus and support staff',
    title: 'Know who is on the grounds, without a paper register',
    body: 'Each part of the campus is its own check-in zone. Staff clock in where they work, and the record shows the time and the place.',
    points: [
      'QR, biometric and WhatsApp check-in — no new hardware to buy',
      'Separate zones for main campus, hostels, sports fields and off-site venues',
      'Live view of who is present, late or absent',
      'Shift rosters for hostel duty, sport and events',
    ],
  },
  {
    icon: Bus,
    eyebrow: 'Learner transport',
    title: 'Every trip starts with a verified driver and a checked vehicle',
    body: 'Before a school vehicle leaves, the driver is confirmed and the vehicle check is signed. Once it is moving, you can see where it is.',
    points: [
      'Biometric driver check-in, so only the rostered driver takes the route',
      'Pre-trip checklist with a digital signature: tyres, brakes, lights, exits',
      'Live vehicle tracking on the route, using the units already fitted',
      "Incident reports from the driver's phone, signed off by a manager",
    ],
  },
  {
    icon: Wallet,
    eyebrow: 'Bursar and finance committee',
    title: 'Pay for hours that were worked, and prove it',
    body: 'Overtime for sport, hostel duty and late bus runs is calculated from verified clock-ins, not from handwritten claims.',
    points: [
      'BCEA overtime: 1.5× normal overtime, 2× for Sundays and public holidays',
      'Payroll export for Sage, Xero and PaySpace, plus the SARS EMP201 figures',
      'Reports on absenteeism, late arrivals and overtime trends',
      'Every change logged, ready for auditors and the SGB',
    ],
  },
]

const audiences = [
  {
    icon: GraduationCap,
    role: 'Principals and executives',
    need: 'Duty of care you can show',
    points: [
      'One live view of staff and vehicles across the campus',
      'Signed vehicle checks and incident reports on record',
      'No change to how educators or learners use your school system',
    ],
  },
  {
    icon: ShieldCheck,
    role: 'School governing bodies',
    need: 'Oversight without the paperwork',
    points: [
      'Evidence of labour-law compliance for support staff',
      'A clear audit trail behind every overtime rand',
      'A short pilot before any school-wide commitment',
    ],
  },
  {
    icon: FileSpreadsheet,
    role: 'Bursars',
    need: 'Payroll that reconciles itself',
    points: [
      'Hours and overtime ready for your payroll package',
      'No re-typing of registers at month end',
      'Predictable monthly pricing per staff member',
    ],
  },
]

const pilotSteps = [
  {
    step: 'Days 1–2',
    title: 'Set up',
    body: 'We load your campus zones, your grounds team and two school vehicles, and put up the check-in codes.',
  },
  {
    step: 'Days 3–12',
    title: 'Run alongside your current process',
    body: 'Staff and drivers clock in on their phones. Your paper register keeps running so you can compare the two.',
  },
  {
    step: 'Days 13–14',
    title: 'Review with the bursar',
    body: 'We sit down with the hours, overtime and vehicle checks recorded, and you decide whether to roll out further.',
  },
]

const faqs = [
  {
    q: 'Do we have to replace our school system?',
    a: 'No. Your school system keeps handling learners, marks, fees and parent communication. EazyOps covers support staff, transport and the physical campus.',
  },
  {
    q: 'How does EazyOps work with Ed-admin, d6, ADAM, Edupac or Tes Engage?',
    a: 'EazyOps runs alongside them. Where you want staff or attendance information shared between the two, we set that up for your school, and it depends on the access your provider grants.',
  },
  {
    q: 'Do staff need a smartphone?',
    a: 'Not all of them. Staff can scan a QR code, check in on WhatsApp, or use biometric check-in at a shared device.',
  },
  {
    q: 'What do we need for vehicle tracking?',
    a: 'The tracking units already fitted to your school vehicles. Drivers do their check-in and pre-trip check on a phone.',
  },
  {
    q: 'How is staff information protected?',
    a: 'Access is limited by role, so a supervisor sees only their team. Every change is logged, and records are kept with the POPIA in mind. See our Privacy Policy for the detail.',
  },
]

const fadeUp = {
  initial: { opacity: 0, y: 20 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true },
}

const Schools = () => {
  return (
    <div className="schools-page" id="schools">
      <Navbar />

      {/* Hero */}
      <section className="schools-hero">
        <div className="schools-hero__background geometric-pattern" />
        <div className="schools-hero__fade" />

        <div className="schools-container schools-hero__container">
          <div className="schools-hero__layout">
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7 }}
              className="schools-hero__copy"
            >
              <div className="schools-hero__badge">
                <GraduationCap className="schools-hero__badge-icon" />
                EazyOps for Schools
              </div>

              <h1 className="schools-hero__title">
                Your school system runs the classroom. EazyOps runs{' '}
                <span className="schools-hero__title-accent">everything around it.</span>
              </h1>

              <p className="schools-hero__lead">
                Verified attendance for support staff, safer learner transport and BCEA-ready
                payroll — for South African schools, alongside the school system you already use.
              </p>

              <div className="schools-actions">
                <Button size="lg" className="schools-button schools-button--primary">
                  <Link to="/get-started?plan=Trial">
                    Book a 14-day school pilot
                    <ArrowRight className="schools-button__icon" />
                  </Link>
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  className="schools-button schools-button--outline"
                >
                  <a href="#covered">See what's covered</a>
                </Button>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.15 }}
              className="schools-hero__preview"
            >
              <Card className="schools-board">
                <div className="schools-board__header">
                  <div>
                    <p className="schools-board__eyebrow">Example view</p>
                    <h2 className="schools-board__title">Campus this morning</h2>
                  </div>
                  <span className="schools-board__live">
                    <span className="schools-board__live-dot" />
                    Live · 06:40
                  </span>
                </div>
                <ul className="schools-board__list">
                  {boardRows.map((row) => (
                    <li key={row.place} className="schools-board__row">
                      <div className="schools-board__icon-wrap">
                        <row.icon className="schools-board__icon" />
                      </div>
                      <div className="schools-board__copy">
                        <p className="schools-board__place">{row.place}</p>
                        <p className="schools-board__detail">{row.detail}</p>
                      </div>
                      <span className={`schools-status ${toneClass[row.tone]}`}>{row.status}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Works alongside */}
      <section className="schools-systems">
        <div className="schools-container schools-systems__content">
          <p className="schools-systems__label">
            Works alongside the school system you already use
          </p>
          <ul className="schools-systems__list">
            {schoolSystems.map((name) => (
              <li key={name} className="schools-systems__item">
                {name}
              </li>
            ))}
          </ul>
          <p className="schools-systems__note">
            Data sharing is set up per school and depends on the access each provider grants.
            Product names belong to their owners; EazyOps is not affiliated with or endorsed by
            them.
          </p>
        </div>
      </section>

      {/* The gap */}
      <section className="schools-section">
        <div className="schools-container">
          <motion.div {...fadeUp} className="schools-section-heading">
            <span className="schools-section__eyebrow">The gap</span>
            <h2 className="schools-section__title">
              A partner to your school system, not a replacement
            </h2>
            <p className="schools-section__description">
              School systems are built for learners and educators. The people and vehicles that keep
              the campus running are usually still on paper.
            </p>
          </motion.div>

          <div className="schools-grid schools-grid--two">
            <motion.div {...fadeUp}>
              <Card className="schools-card">
                <h3 className="schools-card__title">Your school system</h3>
                <p className="schools-card__subtitle">Stays exactly as it is</p>
                <ul className="schools-list">
                  {yourSystem.map((item) => (
                    <li key={item} className="schools-list__item schools-list__item--muted">
                      <Check className="schools-list__icon schools-list__icon--muted" />
                      {item}
                    </li>
                  ))}
                </ul>
              </Card>
            </motion.div>
            <motion.div {...fadeUp} transition={{ delay: 0.1 }}>
              <Card className="schools-card schools-card--highlight">
                <h3 className="schools-card__title">EasyOps</h3>
                <p className="schools-card__subtitle">Covers what it doesn't</p>
                <ul className="schools-list">
                  {eazyOps.map((item) => (
                    <li key={item} className="schools-list__item">
                      <BadgeCheck className="schools-list__icon" />
                      {item}
                    </li>
                  ))}
                </ul>
              </Card>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Pillars */}
      <section
        id="covered"
        className="schools-section schools-section--tinted schools-section--anchor"
      >
        <div className="schools-container">
          <motion.div {...fadeUp} className="schools-section-heading">
            <span className="schools-section__eyebrow">What's covered</span>
            <h2 className="schools-section__title schools-section__title--no-margin">
              Three parts of school life that paper can't keep up with
            </h2>
          </motion.div>

          <div className="schools-grid schools-grid--three schools-grid--three-lg">
            {pillars.map((pillar, i) => (
              <motion.div key={pillar.eyebrow} {...fadeUp} transition={{ delay: i * 0.08 }}>
                <Card className="schools-card schools-card--hoverable">
                  <div className="schools-pillar__icon-wrap">
                    <pillar.icon className="schools-pillar__icon" />
                  </div>
                  <p className="schools-pillar__eyebrow">{pillar.eyebrow}</p>
                  <h3 className="schools-card__title schools-card__title--spaced">
                    {pillar.title}
                  </h3>
                  <p className="schools-card__body">{pillar.body}</p>
                  <ul className="schools-list">
                    {pillar.points.map((point) => (
                      <li key={point} className="schools-list__item schools-list__item--subtle">
                        <Check className="schools-list__icon schools-list__icon--primary" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Audiences */}
      <section className="schools-section schools-section--audiences">
        <div className="schools-container">
          <motion.div {...fadeUp} className="schools-section-heading">
            <h2 className="schools-section__title">What each decision-maker gets</h2>
            <p className="schools-section__description">
              The same records answer three different sets of questions.
            </p>
          </motion.div>

          <div className="schools-grid schools-grid--three">
            {audiences.map((a, i) => (
              <motion.div key={a.role} {...fadeUp} transition={{ delay: i * 0.08 }}>
                <div className="schools-audience">
                  <a.icon className="schools-audience__icon" />
                  <p className="schools-audience__role">{a.role}</p>
                  <h3 className="schools-audience__need">{a.need}</h3>
                  <ul className="schools-list">
                    {a.points.map((point) => (
                      <li key={point} className="schools-list__item">
                        <Check className="schools-list__icon" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Calculator */}
      <section
        id="calculator"
        className="schools-section schools-section--tinted schools-section--anchor"
      >
        <div className="schools-container">
          <motion.div
            {...fadeUp}
            className="schools-section-heading schools-section-heading--compact"
          >
            <span className="schools-section__eyebrow">For the bursar</span>
            <h2 className="schools-section__title">What could your school save each month?</h2>
            <p className="schools-section__description">
              Move the sliders to match your support staff and vehicles.
            </p>
          </motion.div>
          <div className="schools-calculator">
            <SchoolsRoiCalculator />
          </div>
        </div>
      </section>

      {/* Pilot */}
      <section id="pilot" className="schools-section schools-section--anchor">
        <div className="schools-container">
          <motion.div {...fadeUp} className="schools-section-heading">
            <span className="schools-section__eyebrow">Start small</span>
            <h2 className="schools-section__title">
              A 14-day pilot with your grounds team and two vehicles
            </h2>
            <p className="schools-section__description">
              No card required, and nothing changes in your school system.
            </p>
          </motion.div>

          <ol className="schools-grid schools-grid--three schools-pilot">
            {pilotSteps.map((s, i) => (
              <motion.li key={s.title} {...fadeUp} transition={{ delay: i * 0.08 }}>
                <Card className="schools-card">
                  <div className="schools-step__top">
                    <span className="schools-step__number">{i + 1}</span>
                    <span className="schools-step__label">{s.step}</span>
                  </div>
                  <h3 className="schools-card__title">{s.title}</h3>
                  <p className="schools-card__body">{s.body}</p>
                </Card>
              </motion.li>
            ))}
          </ol>
        </div>
      </section>

      {/* FAQ */}
      <section className="schools-section schools-section--tinted">
        <div className="schools-container">
          <motion.div
            {...fadeUp}
            className="schools-section-heading schools-section-heading--compact"
          >
            <h2 className="schools-section__title schools-section__title--no-margin">
              Questions schools ask us
            </h2>
          </motion.div>
          <Accordion defaultValue={[faqs[0].q]} className="schools-faq">
            {faqs.map((f) => (
              <AccordionItem key={f.q} value={f.q} className="schools-faq__item">
                <AccordionTrigger className="schools-faq__trigger">{f.q}</AccordionTrigger>
                <AccordionContent className="schools-faq__answer">{f.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>

      {/* CTA */}
      <section className="schools-section">
        <div className="schools-container">
          <motion.div {...fadeUp} className="schools-cta geometric-pattern">
            <div className="schools-cta__icons">
              <ScanLine className="schools-cta__icon" />
              <ClipboardCheck className="schools-cta__icon" />
              <Bus className="schools-cta__icon" />
            </div>
            <h2 className="schools-cta__title">See it running at your school before you decide</h2>
            <p className="schools-cta__lead">
              Tell us about your campus and we'll set up the pilot with you.
            </p>
            <div className="schools-actions schools-cta__actions">
              <Button
                size="lg"
                className="schools-button schools-button--primary schools-button--wide"
              >
                <Link to="/get-started?plan=Trial">
                  Book a school pilot
                  <ArrowRight className="schools-button__icon" />
                </Link>
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="schools-button schools-button--outline schools-button--wide"
              >
                <Link to="/contact">Talk to our team</Link>
              </Button>
            </div>
          </motion.div>
        </div>
      </section>

      <Footer />
    </div>
  )
}

export default Schools
