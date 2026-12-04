import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Cpu,
  HeartHandshake,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Truck,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import Magnetic from '../../components/motion/Magnetic';
import SpotlightCard from '../../components/motion/SpotlightCard';

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Submit & Schedule Pickup',
    desc: 'Donors upload device photos, condition notes, and pickup address. EcoAssistant helps classify e-waste safely.',
    Icon: Truck,
  },
  {
    step: '02',
    title: 'Verified NGO Collection',
    desc: 'Only Admin-approved NGOs can claim pending pickup requests and collect electronics responsibly.',
    Icon: ShieldCheck,
  },
  {
    step: '03',
    title: 'Transparent Refurbishment',
    desc: 'Technicians log every diagnostic test and replaced component—or route non-repairable units for certified recycling.',
    Icon: Wrench,
  },
  {
    step: '04',
    title: 'Affordable Circular Reuse',
    desc: 'Customers inspect the complete NGO repair trail before purchasing reliable, affordable refurbished devices.',
    Icon: ShoppingBag,
  },
];

export default function Home() {
  const { firebaseUser, role } = useAuth();

  const getDashboardLink = () => {
    if (role === 'donor') return '/donor/donate';
    if (role === 'ngo') return '/ngo';
    if (role === 'admin') return '/admin';
    if (role === 'customer') return '/marketplace';
    return '/register';
  };

  return (
    <div className="bg-slate-50">
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-slate-900 text-white">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(16,185,129,0.22),_transparent_55%)]" />
        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-semibold text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" />
                Circular E-Waste Ecosystem
              </div>

              <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl">
                Give Old Electronics a{' '}
                <span className="text-eco-mint">Verified Second Life.</span>
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
                EcoLoop bridges the trust gap in electronic waste management. Donate
                unused tech, let verified NGOs refurbish and document every repair,
                and empower students and communities with affordable, audited devices.
              </p>

              <div className="mt-8 flex flex-wrap gap-3.5">
                <Magnetic>
                  <Link
                    to={firebaseUser ? getDashboardLink() : '/register'}
                    className="inline-flex items-center gap-2 rounded-xl bg-eco-mint px-6 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400"
                  >
                    {firebaseUser ? 'Go to My Portal' : 'Donate a Device'}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Magnetic>
                {role !== 'donor' && (
                  <Magnetic>
                    <Link
                      to="/marketplace"
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-6 py-3.5 text-sm font-semibold text-white transition hover:border-slate-600 hover:bg-slate-800"
                    >
                      <ShoppingBag className="h-4 w-4 text-eco-mint" />
                      Browse Refurbished Store
                    </Link>
                  </Magnetic>
                )}
              </div>
            </div>

            {/* Hero Feature Card */}
            <div className="lg:col-span-5">
              <SpotlightCard
                dark
                className="rounded-3xl border border-slate-700/80 bg-slate-800/70 p-6 shadow-2xl backdrop-blur"
              >
                <div className="flex items-center justify-between border-b border-slate-700 pb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-eco-emerald text-emerald-300">
                      <Cpu className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                        Transparent Audit Trail
                      </p>
                      <h3 className="text-sm font-bold text-white">
                        Every Device Tells Its Repair Story
                      </h3>
                    </div>
                  </div>
                </div>

                <div className="mt-4 space-y-3">
                  <div className="rounded-xl bg-slate-900/70 p-3.5">
                    <p className="text-xs font-semibold text-emerald-400">
                      1. Donor Triage
                    </p>
                    <p className="mt-1 text-xs text-slate-300">
                      ThinkPad T480 • Minor battery wear • Scheduled for pickup
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-900/70 p-3.5">
                    <p className="text-xs font-semibold text-sky-400">
                      2. Verified NGO Repair Log
                    </p>
                    <p className="mt-1 text-xs text-slate-300">
                      Replaced 256GB NVMe SSD, installed new 48Wh battery, re-pasted
                      CPU thermals, passed 4hr stress test.
                    </p>
                  </div>
                  <div className="rounded-xl bg-emerald-950/60 border border-emerald-500/30 p-3.5">
                    <p className="text-xs font-semibold text-emerald-300">
                      3. Ready for Reuse Marketplace
                    </p>
                    <p className="mt-1 text-xs text-slate-200">
                      Listed with complete repairSummary &amp; NGO verification badge.
                    </p>
                  </div>
                </div>
              </SpotlightCard>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="text-center">
          <span className="text-xs font-bold uppercase tracking-wider text-eco-emerald">
            How EcoLoop Works
          </span>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">
            End-to-End Circular Accountability
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-slate-600">
            Designed around verified roles, real-time Firestore tracking, and
            Gemini-powered eco guidance at every stage.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_STEPS.map((item) => {
            const Icon = item.Icon;
            return (
              <SpotlightCard
                key={item.step}
                className="liquid-glass relative rounded-2xl p-6 transition hover:border-emerald-300/60"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-eco-emerald">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="text-2xl font-extrabold text-slate-200">
                    {item.step}
                  </span>
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {item.desc}
                </p>
              </SpotlightCard>
            );
          })}
        </div>
      </section>

      {/* Role Cards */}
      <section className="border-t border-slate-200 bg-white py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <SpotlightCard className="rounded-2xl border border-slate-200 bg-slate-50 p-6 shadow-sm">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-eco-emerald">
                <HeartHandshake className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-lg font-bold text-slate-900">
                For Device Donors
              </h3>
              <p className="mt-2 text-sm text-slate-600">
                Turn idle laptops, phones, and monitors into social impact. Track
                your donation live from pickup to refurbishment or recycling.
              </p>
              <Link
                to="/register"
                className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-eco-emerald hover:underline"
              >
                Register as Donor <ArrowRight className="h-4 w-4" />
              </Link>
            </SpotlightCard>

            <SpotlightCard className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-6 shadow-sm">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-eco-emerald text-white">
                <Wrench className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-lg font-bold text-slate-900">
                For Refurbishment NGOs
              </h3>
              <p className="mt-2 text-sm text-slate-600">
                Get admin-verified to claim nearby e-waste pickups, log parts
                replaced, and publish certified hardware to the marketplace.
              </p>
              <Link
                to="/register"
                className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-eco-emerald hover:underline"
              >
                Apply as NGO Partner <ArrowRight className="h-4 w-4" />
              </Link>
            </SpotlightCard>

            <SpotlightCard className="rounded-2xl border border-slate-200 bg-slate-50 p-6 shadow-sm">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-eco-emerald">
                <ShoppingBag className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-lg font-bold text-slate-900">
                For Reuse Customers
              </h3>
              <p className="mt-2 text-sm text-slate-600">
                Shop budget-friendly refurbished tech with complete NGO repair
                histories, verified components, and zero hidden defects.
              </p>
              {role === 'donor' ? (
                <Link
                  to="/donor/donations"
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-eco-emerald hover:underline"
                >
                  Track My Donations <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <Link
                  to="/marketplace"
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-eco-emerald hover:underline"
                >
                  Explore Marketplace <ArrowRight className="h-4 w-4" />
                </Link>
              )}
            </SpotlightCard>
          </div>
        </div>
      </section>
    </div>
  );
}
