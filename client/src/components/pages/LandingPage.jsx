import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Activity,
  Trophy,
  Sparkles,
  FolderKanban,
  Network,
  FileText,
  ChevronDown,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  GitBranch,
} from 'lucide-react'
import CosmicBackground from '../shared/CosmicBackground'
import BrandLogo from '../shared/BrandLogo'
import OutlinedTitle from '../shared/OutlinedTitle'
import Button from '../shared/Button'
import GlassCard from '../shared/GlassCard'
import PublicNavbar from '../layout/PublicNavbar'
import { GithubIcon, LinkedinIcon, InstagramIcon } from '../layout/SocialIcons'

function CountUp({ end, suffix = '', duration = 1800 }) {
  const [count, setCount] = useState(0)

  useEffect(() => {
    let startTime = null
    const step = (timestamp) => {
      if (!startTime) startTime = timestamp
      const progress = Math.min((timestamp - startTime) / duration, 1)
      // Ease out cubic
      const eased = 1 - Math.pow(1 - progress, 3)
      setCount(Math.floor(eased * end))
      if (progress < 1) {
        requestAnimationFrame(step)
      }
    }
    requestAnimationFrame(step)
  }, [end, duration])

  return (
    <span>
      {count.toLocaleString()}
      {suffix}
    </span>
  )
}

export default function LandingPage() {
  const navigate = useNavigate()

  const [stats, setStats] = useState([
    { label: 'Students Tracked', value: 1420, suffix: '+', detail: 'Active learners enrolled' },
    { label: 'Repositories Synced', value: 3850, suffix: '+', detail: 'Public & academic codebases' },
    { label: 'Commits Analyzed', value: 98400, suffix: '+', detail: 'Continuous developer activity' },
    { label: 'Active This Week', value: 89, suffix: '%', detail: 'Consistent contribution rate' },
  ])

  useEffect(() => {
    const apiBase = (
      import.meta.env?.VITE_API_URL ||
      import.meta.env?.VITE_API_BASE_URL ||
      '/api'
    ).replace(/\/+$/, '')
    fetch(`${apiBase}/public/stats`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        const d = json?.data || json
        if (d && (d.totalCommits || d.activeStudents)) {
          setStats([
            {
              label: 'Students Tracked',
              value: d.activeStudents || 1420,
              suffix: '+',
              detail: 'Active learners enrolled',
            },
            {
              label: 'Repositories Synced',
              value: d.trackedRepositories || 3850,
              suffix: '+',
              detail: 'Public & academic codebases',
            },
            {
              label: 'Commits Analyzed',
              value: d.totalCommits || 98400,
              suffix: '+',
              detail: 'Continuous developer activity',
            },
            {
              label: 'Languages Tracked',
              value: d.languagesCount || 24,
              suffix: '+',
              detail: 'Diverse technology stack',
            },
          ])
        }
      })
      .catch(() => {})
  }, [])

  const features = [
    {
      title: 'Contribution Heatmap',
      desc: 'Full 52-week activity visualization in a crimson spectrum with streak analytics and daily commit density.',
      icon: Activity,
      tag: 'VISUALIZATION',
    },
    {
      title: 'Developer Leaderboard',
      desc: 'Transparent department rankings balanced across active days, completed milestones, and PR contributions.',
      icon: Trophy,
      tag: 'ENGAGEMENT',
    },
    {
      title: 'AI Developer Insights',
      desc: 'Automated developer archetypes, code consistency scoring, strength signals, and recommended next skills.',
      icon: Sparkles,
      tag: 'INTELLIGENCE',
    },
    {
      title: 'Project & Milestone Tracker',
      desc: 'Progress rings, milestone deliverables, deadline alerts, and faculty mentor feedback in a clean Kanban view.',
      icon: FolderKanban,
      tag: 'MANAGEMENT',
    },
    {
      title: 'Skill Development Matrix',
      desc: 'Multi-language and framework radar mapping student competency against curriculum benchmarks.',
      icon: Network,
      tag: 'EVALUATION',
    },
    {
      title: 'Weekly & Monthly Reports',
      desc: 'Automated executive summaries and student performance dossiers ready for one-click PDF export.',
      icon: FileText,
      tag: 'COMPLIANCE',
    },
  ]

  const steps = [
    {
      step: '01',
      title: 'Connect with GitHub',
      desc: 'Authenticate through GitHub OAuth. Tokens are encrypted using military-grade AES-256-GCM.',
    },
    {
      step: '02',
      title: 'Select Repositories',
      desc: 'Students retain complete sovereignty over shared repositories. Private data remains isolated.',
    },
    {
      step: '03',
      title: 'Track, Review & Celebrate',
      desc: 'Faculty mentors review milestone progress and celebrate student developer velocity.',
    },
  ]

  return (
    <div className="min-h-screen bg-bg text-text font-sans selection:bg-[#c8102e] selection:text-white">
      {/* =========================================================================
          HERO SECTION (Matching user reference template: Red Cosmic Sky + Mountains)
         ========================================================================= */}
      <section className="relative min-h-screen flex flex-col justify-between overflow-hidden">
        <CosmicBackground variant="full">
          {/* Top Transparent Minimal Navbar */}
          <PublicNavbar />

          {/* Centered Hero Content */}
          <div className="max-w-5xl mx-auto px-6 py-20 md:py-28 flex flex-col items-center text-center">
            {/* Signature Outlined Title Box */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
              className="mb-6"
            >
              <OutlinedTitle size="xl">CAMPUS TRACER</OutlinedTitle>
            </motion.div>

            {/* Subtitle */}
            <motion.p
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
              className="text-lg md:text-xl text-white/90 max-w-2xl font-normal leading-relaxed mb-8"
            >
              Track, analyze and celebrate every commit across your department.
            </motion.p>

            {/* Author / Attribution Style Row */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.25 }}
              className="flex items-center gap-3 mb-10 px-4 py-2 rounded-full bg-white/[0.08] border border-white/20 backdrop-blur-md"
            >
              <div className="w-7 h-7 rounded-full bg-[#8b0a1e] border border-white/40 flex items-center justify-center font-bold text-xs text-white shadow-sm">
                C
              </div>
              <span className="text-sm font-medium text-white/85">
                Built for the <strong className="text-white">CSE Department</strong>
              </span>
            </motion.div>

            {/* Action Buttons */}
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.35 }}
              className="flex flex-col sm:flex-row items-center gap-4 w-full sm:w-auto"
            >
              <Button
                variant="primary"
                size="lg"
                onClick={() => navigate('/login')}
                className="w-full sm:w-auto"
              >
                Login with GitHub
              </Button>
              <Button
                variant="secondary"
                size="lg"
                onClick={() => {
                  const el = document.getElementById('features')
                  el?.scrollIntoView({ behavior: 'smooth' })
                }}
                className="w-full sm:w-auto text-white border-white/30 hover:bg-white/10 hover:text-white"
              >
                Explore Features
              </Button>
            </motion.div>
          </div>

          {/* Scroll Down Indicator */}
          <div className="pb-8 flex justify-center">
            <a
              href="#stats"
              aria-label="Scroll to stats"
              className="flex flex-col items-center gap-1 text-white/60 hover:text-white transition-colors"
            >
              <span className="text-label uppercase tracking-label font-semibold font-body">
                Explore
              </span>
              <ChevronDown className="w-5 h-5 animate-bounce" />
            </a>
          </div>
        </CosmicBackground>
      </section>

      {/* =========================================================================
          SECTION 1: STATS STRIP WITH ANIMATED COUNT-UP NUMBERS
         ========================================================================= */}
      <section id="stats" className="relative z-10 py-16 px-6 bg-surface-2/60 border-y border-border">
        <div className="max-w-[1200px] mx-auto">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 md:gap-8">
            {stats.map((stat) => (
              <GlassCard
                key={stat.label}
                hoverable
                className="flex flex-col items-center text-center p-6 md:p-8 border-t-2 border-accent/60 hover:border-accent hover:shadow-lg transition-all duration-200"
              >
                <div className="text-3xl md:text-5xl font-extrabold text-text mb-2 tabular-nums tracking-tight">
                  <CountUp end={stat.value} suffix={stat.suffix} />
                </div>
                <div className="text-sm font-bold text-text-muted uppercase tracking-wider mb-1">
                  {stat.label}
                </div>
                <div className="text-xs text-text-muted/80">{stat.detail}</div>
              </GlassCard>
            ))}
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 2: FEATURE GRID OF GLASS CARDS
         ========================================================================= */}
      <section id="features" className="relative z-10 py-24 px-6 md:px-12 lg:px-16 bg-bg">
        <div className="max-w-[1200px] mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <span className="section-eyebrow text-accent font-semibold tracking-wider text-xs uppercase">EXCELLENCE AT SCALE</span>
            <h2 className="text-[clamp(32px,3.5vw,40px)] font-bold text-text tracking-tight mb-4 mt-2">
              Comprehensive Developer Metrics for Campus
            </h2>
            <p className="text-text-muted text-base leading-relaxed">
              Designed from the ground up for computer science departments, balancing
              transparent faculty monitoring with rigorous student privacy.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8">
            {features.map((feat) => {
              const Icon = feat.icon
              return (
                <GlassCard
                  key={feat.title}
                  hoverable
                  className="flex flex-col justify-between p-7 group"
                >
                  <div>
                    <div className="flex items-center justify-between mb-6">
                      <div className="p-3 rounded-xl bg-accent-soft border border-border text-accent group-hover:text-white group-hover:bg-accent transition-colors shadow-sm">
                        <Icon className="w-6 h-6" />
                      </div>
                      <span className="text-label font-semibold tracking-label text-text-muted uppercase text-xs">
                        {feat.tag}
                      </span>
                    </div>

                    <h3 className="text-xl font-bold text-text mb-3 tracking-tight">
                      {feat.title}
                    </h3>
                    <p className="text-sm font-normal text-text-muted leading-relaxed mb-6">
                      {feat.desc}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 text-xs font-semibold text-text group-hover:text-accent transition-colors">
                    <span>Learn more</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                  </div>
                </GlassCard>
              )
            })}
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 3: HOW IT WORKS (3-Step Section)
         ========================================================================= */}
      <section className="relative z-10 py-20 px-6 bg-surface border-t border-border">
        <div className="max-w-[1200px] mx-auto">
          <div className="text-center max-w-xl mx-auto mb-16">
            <span className="section-eyebrow text-accent font-semibold tracking-wider text-xs uppercase">WORKFLOW</span>
            <h2 className="text-[clamp(32px,3.5vw,40px)] font-bold text-text tracking-tight mb-3 mt-2">
              How It Works
            </h2>
            <p className="text-text-muted text-sm">
              Zero-friction integration for both students and faculty in three transparent steps.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {steps.map((item) => (
              <GlassCard key={item.step} className="p-8 relative">
                <div className="text-5xl font-extrabold text-accent/20 mb-4 font-mono">
                  {item.step}
                </div>
                <h3 className="text-xl font-bold text-text mb-2">{item.title}</h3>
                <p className="text-sm text-text-muted leading-relaxed">{item.desc}</p>
              </GlassCard>
            ))}
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 4: CALL TO ACTION BANNER
         ========================================================================= */}
      <section className="relative z-10 py-20 px-6 bg-bg">
        <div className="max-w-5xl mx-auto">
          <GlassCard
            hoverable={false}
            className="p-10 md:p-14 text-center border-border bg-gradient-to-b from-accent-soft to-surface shadow-md"
          >
            <span className="section-eyebrow text-accent font-semibold tracking-wider text-xs uppercase">GET STARTED NOW</span>
            <h2 className="text-[clamp(32px,3.5vw,40px)] font-bold text-text mb-4 tracking-tight mt-2">
              Ready to elevate developer culture on campus?
            </h2>
            <p className="text-text-muted text-base max-w-xl mx-auto mb-8">
              Join hundreds of student builders tracking projects, sharpening skills,
              and earning recognition across the computer science department.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Button variant="primary" size="lg" onClick={() => navigate('/login')}>
                Sign in with GitHub
              </Button>
              <Button
                variant="secondary"
                size="lg"
                onClick={() => navigate('/login?mode=faculty')}
              >
                Faculty & Coordinator Portal
              </Button>
            </div>
          </GlassCard>
        </div>
      </section>

      {/* =========================================================================
          SECTION 5: FOOTER (Clean Campus style)
         ========================================================================= */}
      <footer className="relative z-10 py-12 px-6 border-t border-border bg-surface text-text font-sans text-xs">
        <div className="max-w-[1200px] mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex flex-col items-center md:items-start gap-1">
            <Link to="/" className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-text">
              <BrandLogo className="w-6 h-6 shrink-0" />
              <span>
                <span className="text-text dark:text-white">Campus</span>{' '}
                <span className="text-accent">Tracer</span>
              </span>
            </Link>
            <span className="text-text-muted">
              Department of Computer Science & Engineering · Campus Edition
            </span>
          </div>

          <div className="flex items-center gap-6 text-text-muted">
            <Link to="/login" className="hover:text-text transition-colors">
              Sign In
            </Link>
            <a href="#features" className="hover:text-text transition-colors">
              Features
            </a>
            <a href="#stats" className="hover:text-text transition-colors">
              Metrics
            </a>
            <span className="text-border">|</span>
            <div className="flex items-center gap-4">
              <GithubIcon className="w-4 h-4 hover:text-text cursor-pointer" />
              <LinkedinIcon className="w-4 h-4 hover:text-text cursor-pointer" />
              <InstagramIcon className="w-4 h-4 hover:text-text cursor-pointer" />
            </div>
          </div>
        </div>

        <div className="max-w-[1200px] mx-auto mt-8 pt-6 border-t border-border text-center text-text-muted text-[11px]">
          © {new Date().getFullYear()} Campus Tracer. All rights reserved. CSE Department Developer Telemetry.
        </div>
      </footer>
    </div>
  )
}
