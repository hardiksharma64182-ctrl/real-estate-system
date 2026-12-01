import React, { useState, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { OwnerFormModal } from './OwnerFormModal';
import { ConfirmModal } from '../common/ConfirmModal';
import { formatCurrency } from '../../utils/formatters';
import {
  Search,
  Plus,
  Phone,
  Mail,
  MapPin,
  Building,
  Edit2,
  Trash2,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';

export const OwnersPage = () => {
  const { currentUser, owners, properties, deleteOwner, setSelectedProperty } = useApp();

  const [searchTerm, setSearchTerm] = useState('');
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [ownerToEdit, setOwnerToEdit] = useState(null);
  const [ownerToDelete, setOwnerToDelete] = useState(null);

  const isAdmin = currentUser?.role === 'admin';

  const filteredOwners = useMemo(() => {
    return owners.filter((owner) => {
      if (!searchTerm) return true;
      const term = searchTerm.toLowerCase();
      return (
        owner.name?.toLowerCase().includes(term) ||
        owner.email?.toLowerCase().includes(term) ||
        owner.phone?.toLowerCase().includes(term) ||
        owner.address?.toLowerCase().includes(term)
      );
    });
  }, [owners, searchTerm]);

  const getOwnedProperties = (ownerId) => {
    return properties.filter((p) => p.owner_id === ownerId);
  };

  const totalPortfolioValue = useMemo(() => {
    return properties.reduce((sum, p) => sum + (Number(p.price) || 0), 0);
  }, [properties]);

  const handleDeleteConfirm = async () => {
    if (ownerToDelete) {
      await deleteOwner(ownerToDelete.id);
      setOwnerToDelete(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#060f0c] text-white py-10 sm:py-14">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-8 border-b border-emerald-900/60">
          <div>
            <span className="text-xs uppercase font-bold tracking-[0.2em] text-amber-400">
              Asset Stewardship
            </span>
            <h1 className="font-display text-3xl sm:text-5xl font-bold text-white tracking-tight mt-1">
              Verified Owners
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1.5">
              Verified property title holders, portfolio principals, and their active estate holdings.
            </p>
          </div>

          {isAdmin && (
            <button
              onClick={() => {
                setOwnerToEdit(null);
                setFormModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:brightness-105 text-slate-950 font-extrabold text-sm shadow-lg transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Property Owner</span>
            </button>
          )}
        </div>

        {/* Stats Row */}
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-6">
          <div className="p-6 rounded-3xl luxury-card">
            <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
              Total Registered Owners
            </span>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-black text-white">{owners.length}</span>
              <span className="text-xs font-semibold text-emerald-400">Verified Partners</span>
            </div>
          </div>

          <div className="p-6 rounded-3xl luxury-card">
            <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
              Total Owned Estates
            </span>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-black text-amber-400">{properties.length}</span>
              <span className="text-xs font-semibold text-slate-400">Active Listings</span>
            </div>
          </div>

          <div className="p-6 rounded-3xl luxury-card">
            <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
              Combined Portfolio Value
            </span>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-black text-white">{formatCurrency(totalPortfolioValue)}</span>
            </div>
          </div>
        </div>

        {/* Search */}
        <div className="mt-8 luxury-card rounded-3xl p-4 sm:p-5">
          <div className="relative">
            <Search className="w-4 h-4 text-amber-400 absolute left-3.5 top-3.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search owner by legal name, email, phone, or address..."
              className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-[#040d0a] border border-emerald-900/80 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-all"
            />
          </div>
        </div>

        {/* Owners Grid */}
        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6">
          {filteredOwners.map((owner) => {
            const ownedListings = getOwnedProperties(owner.id);
            const totalValue = ownedListings.reduce((sum, p) => sum + (Number(p.price) || 0), 0);

            return (
              <div
                key={owner.id}
                className="luxury-card rounded-3xl hover:border-amber-400/40 transition-all p-6 sm:p-7 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-400 border border-amber-400/30 flex items-center justify-center font-bold text-lg">
                        {(owner.name || 'O').charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <h3 className="text-lg font-bold text-white flex items-center gap-1.5">
                          {owner.name}
                          <ShieldCheck className="w-4 h-4 text-emerald-400" />
                        </h3>
                        <span className="text-xs text-slate-400 font-mono">ID: {owner.id}</span>
                      </div>
                    </div>

                    {isAdmin && (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => {
                            setOwnerToEdit(owner);
                            setFormModalOpen(true);
                          }}
                          className="p-2 text-slate-400 hover:text-amber-300 hover:bg-amber-500/10 rounded-xl transition-colors cursor-pointer"
                          title="Edit Owner"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setOwnerToDelete(owner)}
                          className="p-2 text-slate-400 hover:text-rose-400 hover:bg-rose-950/50 rounded-xl transition-colors cursor-pointer"
                          title="Delete Owner"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Contact Info */}
                  {(owner.phone || owner.email || owner.address) && (
                    <div className="mt-5 space-y-2 text-xs text-slate-300 bg-[#040d0a] p-4 rounded-2xl border border-emerald-900/60">
                      {owner.phone && (
                        <div className="flex items-center gap-2">
                          <Phone className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <a href={`tel:${owner.phone}`} className="hover:text-amber-300 font-medium">
                            {owner.phone}
                          </a>
                        </div>
                      )}
                      {owner.email && (
                        <div className="flex items-center gap-2">
                          <Mail className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <a href={`mailto:${owner.email}`} className="hover:text-amber-300 font-medium truncate">
                            {owner.email}
                          </a>
                        </div>
                      )}
                      {owner.address && (
                        <div className="flex items-start gap-2">
                          <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                          <span className="truncate">{owner.address}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {owner.notes && (
                    <p className="mt-3 text-xs text-amber-200/80 italic bg-amber-500/10 p-3 rounded-xl border border-amber-400/20">
                      &ldquo;{owner.notes}&rdquo;
                    </p>
                  )}
                </div>

                {/* Owned Assets */}
                <div className="mt-6 pt-5 border-t border-emerald-900/60">
                  <div className="flex items-center justify-between text-xs mb-3">
                    <span className="font-bold text-slate-300 flex items-center gap-1.5">
                      <Building className="w-3.5 h-3.5 text-amber-400" />
                      Owned Assets ({ownedListings.length})
                    </span>
                    <span className="font-bold text-amber-400">
                      Value: {formatCurrency(totalValue)}
                    </span>
                  </div>

                  {ownedListings.length === 0 ? (
                    <p className="text-xs text-slate-500 italic">No active properties currently registered.</p>
                  ) : (
                    <div className="space-y-2">
                      {ownedListings.map((prop) => (
                        <div
                          key={prop.id}
                          onClick={() => setSelectedProperty(prop)}
                          className="flex items-center justify-between p-2.5 rounded-xl bg-[#040d0a] hover:bg-emerald-950/60 border border-emerald-900/60 hover:border-amber-400/40 transition-all cursor-pointer group"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={prop.image}
                              alt={prop.name}
                              className="w-10 h-10 rounded-lg object-cover shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white group-hover:text-amber-300 truncate">
                                {prop.name}
                              </p>
                              <p className="text-[10px] text-slate-400 truncate">{prop.location}</p>
                            </div>
                          </div>
                          <div className="text-right shrink-0 pl-2">
                            <span className="text-xs font-bold text-amber-300">
                              {formatCurrency(prop.price)}
                            </span>
                            <ExternalLink className="w-3 h-3 text-slate-400 group-hover:text-amber-400 ml-auto mt-0.5" />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <OwnerFormModal
        isOpen={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        initialData={ownerToEdit}
      />

      <ConfirmModal
        isOpen={Boolean(ownerToDelete)}
        title="Delete Property Owner"
        message={`Are you sure you want to remove owner record for "${ownerToDelete?.name}"? Assigned properties will be unlinked.`}
        confirmText="Yes, Delete Owner"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setOwnerToDelete(null)}
      />
    </div>
  );
};
