import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Menu, X, ChevronDown, Activity, FolderKanban, Network, Sparkles, BarChart3, Trophy } from 'lucide-react'
import { GithubIcon, LinkedinIcon, InstagramIcon } from './SocialIcons'
import Button from '../shared/Button'
import BrandLogo from '../shared/BrandLogo'

export default function PublicNavbar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [featuresOpen, setFeaturesOpen] = useState(false)
  const navigate = useNavigate()

  const featureLinks = [
    { title: 'Contribution Graph', desc: '52-week activity heatmap', to: '/login?next=/student/activity', icon: Activity },
    { title: 'Leaderboard', desc: 'Podium & streak rankings', to: '/login?next=/student/leaderboard', icon: Trophy },
    { title: 'Project Tracker', desc: 'Milestone Kanban & deadlines', to: '/login?next=/student/project-tracker', icon: FolderKanban },
    { title: 'Skill Matrix', desc: 'Language & framework radar', to: '/login?next=/student/skills', icon: Network },
    { title: 'AI Developer Insights', desc: 'Archetype & recommendations', to: '/login?next=/student/insights', icon: Sparkles },
  ]

  return (
    <header className="relative z-40 w-full px-5 md:px-10 lg:px-16 py-5 select-none">
      <div className="max-w-[1200px] mx-auto flex items-center justify-between">
        {/* Left: Brand Logo */}
        <Link
          to="/"
          className="text-2xl md:text-3xl font-extrabold font-sans tracking-tight text-white hover:opacity-95 transition-opacity flex items-center gap-2.5"
        >
          <BrandLogo className="w-8 h-8 shrink-0" />
          <span>
            Campus <span className="text-[#ff4d6a]">Tracer</span>
          </span>
        </Link>

        {/* Desktop Navigation Links */}
        <nav className="hidden md:flex items-center gap-6 lg:gap-8 text-sm font-sans font-medium text-white/90">
          {/* Features Dropdown */}
          <div className="relative">
            <button
              onClick={() => setFeaturesOpen(!featuresOpen)}
              onMouseEnter={() => setFeaturesOpen(true)}
              className="flex items-center gap-1.5 hover:text-white transition-colors py-2 cursor-pointer focus:outline-none"
            >
              <span>Features</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${featuresOpen ? 'rotate-180' : ''}`} />
            </button>

            {featuresOpen && (
              <div
                onMouseLeave={() => setFeaturesOpen(false)}
                className="absolute top-full left-0 w-72 rounded-[12px] bg-[#22030a]/95 border border-white/20 p-2 shadow-2xl backdrop-blur-2xl z-50 flex flex-col gap-1"
              >
                {featureLinks.map((item) => {
                  const Icon = item.icon
                  return (
                    <Link
                      key={item.title}
                      to={item.to}
                      onClick={() => setFeaturesOpen(false)}
                      className="flex items-start gap-3 p-2.5 rounded-[8px] hover:bg-white/10 transition-colors"
                    >
                      <div className="p-1.5 rounded-md bg-white/10 text-white mt-0.5">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="font-semibold text-white text-xs">{item.title}</div>
                        <div className="text-[11px] text-white/60">{item.desc}</div>
                      </div>
                    </Link>
                  )
                })}
              </div>
            )}
          </div>

          <a href="#stats" className="hover:text-white transition-colors">
            Analytics
          </a>

          <a href="#features" className="hover:text-white transition-colors">
            Leaderboard
          </a>

          {/* Social Icons */}
          <div className="flex items-center gap-3.5 pl-2 border-l border-white/20 text-white/80">
            <a
              href="https://github.com"
              target="_blank"
              rel="noreferrer"
              aria-label="GitHub"
              className="hover:text-white hover:scale-110 transition-all"
            >
              <GithubIcon className="w-4 h-4" />
            </a>
            <a
              href="https://linkedin.com"
              target="_blank"
              rel="noreferrer"
              aria-label="LinkedIn"
              className="hover:text-white hover:scale-110 transition-all"
            >
              <LinkedinIcon className="w-4 h-4" />
            </a>
            <a
              href="https://instagram.com"
              target="_blank"
              rel="noreferrer"
              aria-label="Instagram"
              className="hover:text-white hover:scale-110 transition-all"
            >
              <InstagramIcon className="w-4 h-4" />
            </a>
          </div>

          {/* White Primary Login Button */}
          <Button
            variant="primary"
            size="sm"
            onClick={() => navigate('/login')}
            className="ml-2 font-bold"
          >
            Login with GitHub
          </Button>
        </nav>

        {/* Mobile Hamburger Button */}
        <div className="md:hidden flex items-center gap-3">
          <Button
            variant="primary"
            size="sm"
            onClick={() => navigate('/login')}
            className="text-xs px-3 py-1.5"
          >
            Login
          </Button>
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 text-white hover:bg-white/10 rounded-md transition-colors"
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
          >
            {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {/* Mobile Slide-down Glass Menu */}
      {mobileMenuOpen && (
        <div className="md:hidden mt-3 rounded-[14px] bg-[#22030a]/95 border border-white/20 p-5 shadow-2xl backdrop-blur-2xl flex flex-col gap-4">
          <div className="flex flex-col gap-3 font-sans text-sm">
            <div className="text-xs uppercase font-bold tracking-wider text-white/50 px-1">
              Features
            </div>
            {featureLinks.map((item) => (
              <Link
                key={item.title}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2.5 px-3 py-2 rounded-md hover:bg-white/10 text-white"
              >
                <item.icon className="w-4 h-4 text-[#ff4d6a]" />
                <span>{item.title}</span>
              </Link>
            ))}

            <div className="border-t border-white/15 pt-3 flex flex-col gap-2">
              <a
                href="#stats"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 text-white/90 hover:text-white"
              >
                Analytics
              </a>
              <a
                href="#features"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 text-white/90 hover:text-white"
              >
                Leaderboard
              </a>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-white/15 pt-4">
            <div className="flex items-center gap-4 text-white/70">
              <GithubIcon className="w-5 h-5 hover:text-white" />
              <LinkedinIcon className="w-5 h-5 hover:text-white" />
              <InstagramIcon className="w-5 h-5 hover:text-white" />
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setMobileMenuOpen(false)
                navigate('/login')
              }}
            >
              Sign In
            </Button>
          </div>
        </div>
      )}
    </header>
  )
}
