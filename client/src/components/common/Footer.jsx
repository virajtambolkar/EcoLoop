import { Link } from 'react-router-dom';
import { Leaf, Recycle, ShieldCheck, Cpu } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export default function Footer() {
  const { role } = useAuth();
  return (
    <footer className="mt-auto border-t border-slate-200 bg-slate-900 text-slate-300">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
          <div className="md:col-span-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-eco-emerald text-white">
                <Leaf className="h-5 w-5 text-emerald-300" />
              </div>
              <span className="text-lg font-extrabold text-white">
                Eco<span className="text-eco-mint">Loop</span>
              </span>
            </div>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-400">
              A full-stack Circular E-Waste Collection, Refurbishment &amp; Reuse Portal
              connecting conscientious Donors, Admin-Verified Refurbishment NGOs, and
              Reuse Customers with transparent repair trails.
            </p>
            <div className="mt-4 flex flex-wrap gap-3 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-800 px-3 py-1">
                <ShieldCheck className="h-3.5 w-3.5 text-eco-mint" />
                Verified NGOs Only
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-800 px-3 py-1">
                <Recycle className="h-3.5 w-3.5 text-eco-mint" />
                Zero-Landfill Mission
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-800 px-3 py-1">
                <Cpu className="h-3.5 w-3.5 text-eco-mint" />
                Gemini AI Assisted
              </span>
            </div>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">
              Platform Portals
            </h4>
            <ul className="mt-3 space-y-2 text-sm">
              {role !== 'donor' && (
                <li>
                  <Link to="/marketplace" className="transition hover:text-eco-mint">
                    Refurbished Marketplace
                  </Link>
                </li>
              )}
              <li>
                <Link to="/register" className="transition hover:text-eco-mint">
                  Donate E-Waste
                </Link>
              </li>
              <li>
                <Link to="/register" className="transition hover:text-eco-mint">
                  Partner as Refurbishment NGO
                </Link>
              </li>
              <li>
                <Link to="/login" className="transition hover:text-eco-mint">
                  Member Sign In
                </Link>
              </li>
              <li>
                <Link to="/admin/login" className="transition hover:text-eco-mint">
                  Admin Governance Portal
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">
              Platform Stack
            </h4>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              Built with React, Vite, Tailwind CSS, Firebase (Auth, Firestore &amp;
              Storage), Express.js, and Google Gemini AI.
            </p>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-slate-800 pt-6 text-xs text-slate-500 sm:flex-row">
          <p>&copy; {new Date().getFullYear()} EcoLoop Circular Electronics Initiative.</p>
          <p>Closing the loop on electronic waste.</p>
        </div>
      </div>
    </footer>
  );
}
