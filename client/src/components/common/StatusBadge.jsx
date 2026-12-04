import {
  CheckCircle2,
  Clock,
  PackageCheck,
  Recycle,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Truck,
  Wrench,
} from 'lucide-react';

const STATUS_STYLES = {
  // Donation lifecycle
  pending: {
    label: 'Pending Pickup',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    Icon: Clock,
  },
  accepted: {
    label: 'Accepted by NGO',
    classes: 'bg-sky-50 text-sky-800 border-sky-200',
    Icon: PackageCheck,
  },
  picked_up: {
    label: 'Picked Up',
    classes: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    Icon: Truck,
  },
  refurbished: {
    label: 'Refurbished',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Icon: Wrench,
  },
  recycled: {
    label: 'Responsibly Recycled',
    classes: 'bg-teal-50 text-teal-800 border-teal-200',
    Icon: Recycle,
  },

  // Verification statuses
  verified: {
    label: 'Verified NGO',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Icon: ShieldCheck,
  },
  unverified: {
    label: 'Pending Approval',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    Icon: ShieldAlert,
  },

  // Marketplace & Orders
  available: {
    label: 'Available',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Icon: ShoppingBag,
  },
  sold: {
    label: 'Sold / Reused',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    Icon: CheckCircle2,
  },
  placed: {
    label: 'Order Placed',
    classes: 'bg-sky-50 text-sky-800 border-sky-200',
    Icon: ShoppingBag,
  },
  out_for_delivery: {
    label: 'Out for Delivery',
    classes: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    Icon: Truck,
  },
  delivered: {
    label: 'Delivered',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Icon: CheckCircle2,
  },
};

export default function StatusBadge({ status, customLabel, className = '' }) {
  const key = String(status || 'pending').toLowerCase();
  const config = STATUS_STYLES[key] || {
    label: customLabel || status || 'Unknown',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    Icon: Clock,
  };
  const Icon = config.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold tracking-tight ${config.classes} ${className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{customLabel || config.label}</span>
    </span>
  );
}
