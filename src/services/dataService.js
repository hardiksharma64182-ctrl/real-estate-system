import { getSupabaseClient, getSupabaseConfig } from './supabaseClient';
import { generateId } from '../utils/formatters';

// Never fall back to browser storage or mock data.
const requireSupabase = () => {
  const supabase = getSupabaseClient();

  if (!supabase) {
    throw new Error('Supabase is not configured. Check your .env settings.');
  }

  return supabase;
};

const checkError = (error) => {
  if (error) {
    console.error('Supabase error:', {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    const err = new Error(error.message || 'Supabase database operation failed.');
    err.code = error.code;
    err.details = error.details;
    err.hint = error.hint;
    throw err;
  }
};

const fetchRows = async (table) => {
  const supabase = requireSupabase();

  const { data, error } = await supabase
    .from(table)
    .select('*')
    .order('created_at', { ascending: false });

  checkError(error);
  return data ?? [];
};

const insertRow = async (table, record) => {
  const supabase = requireSupabase();

  const { data, error } = await supabase
    .from(table)
    .insert([record])
    .select();

  checkError(error);

  if (!data?.[0]) {
    throw new Error(`Could not create record in ${table}.`);
  }

  return data[0];
};

const updateRow = async (table, id, changes) => {
  const supabase = requireSupabase();

  const { data, error } = await supabase
    .from(table)
    .update(changes)
    .eq('id', id)
    .select();

  checkError(error);

  if (!data?.[0]) {
    if (table === 'properties') {
      const { data: authData } = await supabase.auth.getUser().catch(() => ({ data: null }));
      const user = authData?.user;
      if (!user?.id) {
        throw new Error('Authentication required: sign in as an Admin or property Owner to update properties.');
      }

      const [existingPropRes, profileRes] = await Promise.all([
        supabase.from('properties').select('id, owner_id').eq('id', id).maybeSingle(),
        supabase.from('profiles').select('role, owner_id').eq('id', user.id).maybeSingle(),
      ]);

      const existingProp = existingPropRes?.data;
      const profile = profileRes?.data;

      if (!existingProp) {
        throw new Error(`Property "${id}" was not found.`);
      }
      if (profile?.role === 'customer') {
        throw new Error('Permission denied: Buyer accounts cannot edit properties.');
      }
      if (profile?.role === 'admin') {
        throw new Error(
          'Update blocked by Supabase RLS: the Admin UPDATE policy ("Admins update properties") is missing on public.properties.'
        );
      }
      if (profile?.role === 'owner') {
        if (!profile.owner_id) {
          throw new Error(
            'Your owner profile is not linked to an owner_id. Ask an administrator to link your account.'
          );
        }
        if (String(existingProp.owner_id || '') !== String(profile.owner_id)) {
          throw new Error(
            'Permission denied: you can only edit properties assigned to your own Owner account.'
          );
        }
      }
    }

    throw new Error(`Record not found or update not permitted in ${table}.`);
  }

  return data[0];
};

const deleteRow = async (table, id) => {
  const supabase = requireSupabase();

  const { error } = await supabase
    .from(table)
    .delete()
    .eq('id', id);

  checkError(error);
  return true;
};

export const dataService = {
  isSupabaseActive() {
    return Boolean(getSupabaseClient());
  },

  getDbStatus() {
    const { isConfigured, supabaseUrl } = getSupabaseConfig();

    return {
      connected: isConfigured,
      type: 'Supabase Cloud Database',
      url: isConfigured ? supabaseUrl : 'Not configured',
    };
  },

  // ===================== PROPERTIES =====================

  async getProperties() {
    return fetchRows('properties');
  },

  async addProperty(propertyData) {
    const parseCoordinate = (val, min, max) => {
      if (val === '' || val === null || val === undefined) return null;
      const num = Number(val);
      return Number.isFinite(num) && num >= min && num <= max ? num : null;
    };

    const parsedLat = parseCoordinate(propertyData.latitude, -90, 90);
    const parsedLng = parseCoordinate(propertyData.longitude, -180, 180);

    const newProperty = {
      ...propertyData,
      id: propertyData.id || generateId('prop'),
      price: Number(propertyData.price),
      bedrooms: Math.max(0, Math.round(Number(propertyData.bedrooms ?? 0))),
      bathrooms: Math.max(0, Math.round(Number(propertyData.bathrooms ?? 1))),
      area_sqft: Math.max(0, Number(propertyData.area_sqft ?? 1000)),
      ...(parsedLat !== null ? { latitude: parsedLat } : {}),
      ...(parsedLng !== null ? { longitude: parsedLng } : {}),
      created_at: new Date().toISOString(),
    };

    if (parsedLat === null) delete newProperty.latitude;
    if (parsedLng === null) delete newProperty.longitude;

    return insertRow('properties', newProperty);
  },

  async updateProperty(id, propertyData) {
    if (!id || !String(id).trim()) {
      throw new Error('Property ID is required to update a property.');
    }

    const parseCoordinate = (val, min, max) => {
      if (val === '' || val === null) return null;
      if (val === undefined) return undefined;
      const num = Number(val);
      return Number.isFinite(num) && num >= min && num <= max ? num : undefined;
    };

    const allowedFields = [
      'name',
      'location',
      'address',
      'price',
      'type',
      'bedrooms',
      'bathrooms',
      'area_sqft',
      'availability',
      'featured',
      'owner_id',
      'image',
      'description',
      'amenities',
      'year_built',
      'latitude',
      'longitude',
    ];

    const sanitized = {};
    for (const key of allowedFields) {
      if (propertyData[key] !== undefined) {
        sanitized[key] = propertyData[key];
      }
    }

    if (sanitized.owner_id !== undefined) {
      sanitized.owner_id = sanitized.owner_id ? String(sanitized.owner_id).trim() : null;
    }
    if (sanitized.image !== undefined) {
      sanitized.image = sanitized.image ? String(sanitized.image).trim() : null;
    }
    if (sanitized.price !== undefined) {
      sanitized.price = Number(sanitized.price);
    }
    if (sanitized.bedrooms !== undefined) {
      sanitized.bedrooms = Math.max(0, Math.round(Number(sanitized.bedrooms ?? 0)));
    }
    if (sanitized.bathrooms !== undefined) {
      sanitized.bathrooms = Math.max(0, Math.round(Number(sanitized.bathrooms ?? 1)));
    }
    if (sanitized.area_sqft !== undefined) {
      sanitized.area_sqft = Math.max(0, Number(sanitized.area_sqft ?? 1000));
    }

    const latVal = parseCoordinate(propertyData.latitude, -90, 90);
    const lngVal = parseCoordinate(propertyData.longitude, -180, 180);
    if (latVal === undefined) delete sanitized.latitude;
    else sanitized.latitude = latVal;
    if (lngVal === undefined) delete sanitized.longitude;
    else sanitized.longitude = lngVal;

    return updateRow('properties', id, sanitized);
  },

  async deleteProperty(id) {
    return deleteRow('properties', id);
  },

  // ===================== OWNERS =====================

  async getOwners() {
    return fetchRows('owners');
  },

  async getPublicOwners() {
    return fetchRows('public_owners');
  },

  async addOwner(ownerData) {
    const supabase = requireSupabase();
    const cleanEmail = String(ownerData.email || '').trim().toLowerCase();
    const cleanName = String(ownerData.name || '').trim();
    const cleanPhone = String(ownerData.phone || '').trim();
    const cleanAddress = String(ownerData.address || '').trim();
    const cleanNotes = ownerData.notes ? String(ownerData.notes).trim() : null;

    if (!cleanName || !cleanEmail || !cleanPhone || !cleanAddress) {
      const err = new Error('Owner name, email, phone, and address are required.');
      err.code = 'VALIDATION_ERROR';
      throw err;
    }

    // Check for duplicate email (case-insensitive)
    const { data: existingOwner, error: lookupErr } = await supabase
      .from('owners')
      .select('id')
      .ilike('email', cleanEmail)
      .maybeSingle();

    if (lookupErr && lookupErr.code !== 'PGRST116') {
      checkError(lookupErr);
    }

    if (existingOwner) {
      const err = new Error('An owner with this email address is already registered.');
      err.code = '23505';
      throw err;
    }

    const newOwner = {
      id: ownerData.id || generateId('own'),
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      address: cleanAddress,
      notes: cleanNotes,
      created_at: new Date().toISOString(),
    };

    const createdOwner = await insertRow('owners', newOwner);

    // If a user profile already exists for this email (non-admin), link it safely
    try {
      const { data: existingProfile, error: profileFindErr } = await supabase
        .from('profiles')
        .select('id, role')
        .ilike('email', cleanEmail)
        .maybeSingle();

      if (profileFindErr && profileFindErr.code !== 'PGRST116') {
        throw profileFindErr;
      }

      if (existingProfile && existingProfile.role !== 'admin') {
        const { error: linkErr } = await supabase
          .from('profiles')
          .update({
            owner_id: createdOwner.id,
            role: 'owner',
          })
          .eq('id', existingProfile.id);

        if (linkErr) {
          throw linkErr;
        }
      }
    } catch (linkError) {
      // Roll back the newly inserted owner so no partial/inconsistent state remains
      try {
        await supabase.from('owners').delete().eq('id', createdOwner.id);
      } catch (rollbackErr) {
        if (import.meta.env.DEV) {
          console.error('Owner rollback failed:', rollbackErr);
        }
      }
      checkError(linkError);
    }

    return createdOwner;
  },

  async updateOwner(id, ownerData) {
    const cleanEmail = ownerData.email ? String(ownerData.email).trim().toLowerCase() : undefined;
    const payload = {
      ...(ownerData.name !== undefined && { name: String(ownerData.name).trim() }),
      ...(cleanEmail !== undefined && { email: cleanEmail }),
      ...(ownerData.phone !== undefined && { phone: String(ownerData.phone).trim() }),
      ...(ownerData.address !== undefined && { address: String(ownerData.address).trim() }),
      ...(ownerData.notes !== undefined && {
        notes: ownerData.notes ? String(ownerData.notes).trim() : null,
      }),
    };
    return updateRow('owners', id, payload);
  },

  async deleteOwner(id) {
    return deleteRow('owners', id);
  },

  async linkProfileToOwner(profileId, ownerId) {
    const supabase = requireSupabase();
    if (!profileId) {
      throw new Error('User profile ID is required.');
    }

    const { data: existingProfile, error: findErr } = await supabase
      .from('profiles')
      .select('id, role')
      .eq('id', profileId)
      .maybeSingle();

    checkError(findErr);

    if (!existingProfile) {
      throw new Error('User profile not found.');
    }

    if (existingProfile.role === 'admin') {
      throw new Error('Administrator profiles cannot be linked or converted to owner accounts.');
    }

    const nextRole = ownerId ? 'owner' : 'customer';
    return updateRow('profiles', profileId, {
      owner_id: ownerId || null,
      role: nextRole,
    });
  },

  async createAndLinkOwnerForProfile(profile) {
    const supabase = requireSupabase();
    const profileId = profile?.id;
    const cleanEmail = String(profile?.email || '').trim().toLowerCase();
    const cleanName = String(profile?.name || '').trim() || cleanEmail.split('@')[0];

    if (!profileId || !cleanEmail) {
      throw new Error('Valid profile ID and email are required to create and link an owner.');
    }

    if (profile.role === 'admin') {
      throw new Error('Administrator profiles cannot be linked or converted to owner accounts.');
    }

    const { data: existingOwner, error: lookupErr } = await supabase
      .from('owners')
      .select('*')
      .ilike('email', cleanEmail)
      .maybeSingle();

    if (lookupErr && lookupErr.code !== 'PGRST116') {
      checkError(lookupErr);
    }

    let targetOwner = existingOwner;
    let createdNewOwner = false;

    if (!targetOwner) {
      const newOwnerRecord = {
        id: generateId('own'),
        name: cleanName,
        email: cleanEmail,
        phone: profile.phone ? String(profile.phone).trim() || null : null,
        address: profile.address ? String(profile.address).trim() || null : null,
        notes: 'Created and linked from user profile via Admin Portal.',
        created_at: new Date().toISOString(),
      };
      targetOwner = await insertRow('owners', newOwnerRecord);
      createdNewOwner = true;
    }

    try {
      const updatedProfile = await this.linkProfileToOwner(profileId, targetOwner.id);
      return { owner: targetOwner, profile: updatedProfile, createdNewOwner };
    } catch (linkError) {
      if (createdNewOwner && targetOwner?.id) {
        try {
          await supabase.from('owners').delete().eq('id', targetOwner.id);
        } catch (rollbackErr) {
          if (import.meta.env.DEV) {
            console.error('Owner rollback failed:', rollbackErr);
          }
        }
      }
      throw linkError;
    }
  },

  // ===================== PUBLIC PLATFORM STATS =====================

  async getPublicPlatformStats() {
    const supabase = requireSupabase();
    const { data, error } = await supabase.rpc('get_public_platform_stats');

    if (error) {
      // Allow graceful fallback if the optional public stats RPC has not been applied yet
      if (
        error.code === 'PGRST202' ||
        error.code === '42883' ||
        error.message?.toLowerCase().includes('could not find the function')
      ) {
        return null;
      }
      checkError(error);
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row !== 'object') return null;

    return {
      total_properties:
        row.total_properties !== null && row.total_properties !== undefined
          ? Number(row.total_properties)
          : null,
      registered_owners:
        row.registered_owners !== null && row.registered_owners !== undefined
          ? Number(row.registered_owners)
          : null,
      registered_buyers:
        row.registered_buyers !== null && row.registered_buyers !== undefined
          ? Number(row.registered_buyers)
          : null,
    };
  },

  // ===================== CUSTOMERS & BUYER PROFILES =====================

  async getBuyerProfiles() {
    const supabase = requireSupabase();
    const { data, error } = await supabase
      .from('profiles')
      .select('id, name, email, phone, address, budget_range, role, created_at')
      .eq('role', 'customer')
      .order('created_at', { ascending: false });

    checkError(error);
    return data ?? [];
  },

  async getCustomers() {
    return fetchRows('customers');
  },

  async addCustomer(customerData) {
    const supabase = requireSupabase();
    const cleanEmail = String(customerData.email || '').trim().toLowerCase();
    const cleanName = String(customerData.name || '').trim();

    if (!cleanName || !cleanEmail) {
      throw new Error('Buyer name and email are required.');
    }

    const { data: existingCustomer, error: lookupErr } = await supabase
      .from('customers')
      .select('id')
      .ilike('email', cleanEmail)
      .maybeSingle();

    if (lookupErr && lookupErr.code !== 'PGRST116') {
      checkError(lookupErr);
    }

    if (existingCustomer) {
      const err = new Error('A CRM buyer record with this email address already exists.');
      err.code = '23505';
      throw err;
    }

    const newCustomer = {
      ...customerData,
      name: cleanName,
      email: cleanEmail,
      id: customerData.id || generateId('cust'),
      registration_date:
        customerData.registration_date || new Date().toISOString().split('T')[0],
      created_at: new Date().toISOString(),
    };

    return insertRow('customers', newCustomer);
  },

  async updateCustomer(id, customerData) {
    return updateRow('customers', id, customerData);
  },

  async deleteCustomer(id) {
    return deleteRow('customers', id);
  },

  // ===================== BOOKINGS =====================

  async getBookings() {
    return fetchRows('bookings');
  },

  async addBooking(bookingData) {
    const supabase = requireSupabase();
    const { data: authData, error: authErr } = await supabase.auth.getUser();
    if (authErr) {
      checkError(authErr);
    }

    const authUser = authData?.user || null;
    if (!authUser?.id) {
      throw new Error('Please sign in to your Buyer account before submitting a tour request.');
    }

    const propertyId = String(bookingData.property_id || '').trim();
    const visitDate = String(bookingData.visit_date || '').trim();
    const timeSlot = String(bookingData.time_slot || '').trim();
    const customerName = String(bookingData.customer_name || '').trim();
    const customerEmail = String(
      bookingData.customer_email || authUser.email || ''
    )
      .trim()
      .toLowerCase();
    const customerPhone = String(bookingData.customer_phone || '').trim();

    if (!propertyId || !visitDate || !timeSlot || !customerName || !customerEmail || !customerPhone) {
      throw new Error('Property, visit date, time slot, name, email, and phone are required.');
    }

    // Prevent duplicate active (Pending/Approved) booking for the same property, date, and time slot
    const { data: existingDuplicates, error: dupErr } = await supabase
      .from('bookings')
      .select('id, status')
      .eq('property_id', propertyId)
      .eq('visit_date', visitDate)
      .eq('time_slot', timeSlot)
      .in('status', ['Pending', 'Approved'])
      .or(`user_id.eq.${authUser.id},customer_email.ilike.${customerEmail}`)
      .limit(1);

    if (!dupErr && Array.isArray(existingDuplicates) && existingDuplicates.length > 0) {
      throw new Error(
        `You already have a ${existingDuplicates[0].status.toLowerCase()} tour request for this property on ${visitDate} (${timeSlot}).`
      );
    }

    const newBooking = {
      id: bookingData.id || generateId('bk'),
      user_id: authUser.id,
      property_id: propertyId,
      customer_name: customerName,
      customer_email: customerEmail,
      customer_phone: customerPhone,
      visit_date: visitDate,
      time_slot: timeSlot,
      status: 'Pending',
      notes: bookingData.notes ? String(bookingData.notes).trim() : null,
      created_at: new Date().toISOString(),
    };

    return insertRow('bookings', newBooking);
  },

  async updateBooking(id, updateData) {
    return updateRow('bookings', id, updateData);
  },

  async deleteBooking(id) {
    return deleteRow('bookings', id);
  },

  // ===================== BUYER FAVORITES (SUPABASE RLS) =====================

  async getOrCreateCustomerId(user) {
    if (!user?.id && !user?.email) {
      throw new Error('Authenticated buyer is required.');
    }
    if (user.customer_id) {
      return user.customer_id;
    }

    const supabase = requireSupabase();

    // Try finding existing customer row by user_id or email
    let query = supabase.from('customers').select('id').limit(1);
    if (user.id && user.email) {
      query = query.or(`user_id.eq.${user.id},email.ilike.${user.email}`);
    } else if (user.id) {
      query = query.eq('user_id', user.id);
    } else {
      query = query.ilike('email', user.email);
    }

    const { data: existing, error: findErr } = await query.maybeSingle();
    checkError(findErr);

    if (existing?.id) {
      return existing.id;
    }

    // Create customer row linked to this authenticated user (allowed by RLS)
    const newCustomer = {
      id: generateId('cust'),
      user_id: user.id,
      name: user.name || user.email.split('@')[0],
      email: user.email,
      phone: user.phone || 'Not provided',
      address: user.address || '',
      budget_range: user.budget_range || '$1M - $3M',
      registration_date: new Date().toISOString().split('T')[0],
      created_at: new Date().toISOString(),
    };

    const created = await insertRow('customers', newCustomer);
    return created.id;
  },

  async getCustomerFavorites(user) {
    const supabase = requireSupabase();
    const customerId = await this.getOrCreateCustomerId(user);

    const { data, error } = await supabase
      .from('customer_favorites')
      .select('property_id')
      .eq('customer_id', customerId);

    checkError(error);
    return (data ?? []).map((row) => row.property_id);
  },

  async toggleCustomerFavorite(user, propertyId, isCurrentlyFavorite) {
    const supabase = requireSupabase();
    const customerId = await this.getOrCreateCustomerId(user);

    if (isCurrentlyFavorite) {
      const { error } = await supabase
        .from('customer_favorites')
        .delete()
        .eq('customer_id', customerId)
        .eq('property_id', propertyId);
      checkError(error);
    } else {
      const { error } = await supabase
        .from('customer_favorites')
        .insert([
          {
            id: generateId('fav'),
            customer_id: customerId,
            property_id: propertyId,
          },
        ]);
      checkError(error);
    }

    return this.getCustomerFavorites(user);
  },

  // ===================== STORAGE / IMAGE UPLOAD =====================

  async uploadPropertyImage(file) {
    if (!file) {
      throw new Error('Please select an image first.');
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    const maxBytes = 10 * 1024 * 1024; // 10 MB

    if (!allowedTypes.includes(file.type)) {
      throw new Error('Unsupported image format. Please upload a JPG, PNG, or WebP image.');
    }

    if (file.size > maxBytes) {
      throw new Error('Image exceeds the 10 MB upload limit. Please choose a smaller image.');
    }

    const supabase = requireSupabase();
    const extMap = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    };
    const rawExt = (file.name.split('.').pop() || '').toLowerCase();
    const fileExt = ['jpg', 'jpeg', 'png', 'webp'].includes(rawExt)
      ? rawExt
      : extMap[file.type] || 'jpg';
    const fileName = `${Date.now()}-${Math.random().toString(36).substring(2, 10)}.${fileExt}`;
    const filePath = `properties/${fileName}`;

    const { error } = await supabase.storage
      .from('property-images')
      .upload(filePath, file, {
        contentType: file.type,
        cacheControl: '3600',
        upsert: false,
      });

    if (error) {
      if (
        error.message?.toLowerCase().includes('bucket') ||
        error.statusCode === '404'
      ) {
        const bucketErr = new Error(
          'Storage bucket "property-images" is not provisioned in Supabase yet. Apply the storage migration before uploading files.'
        );
        bucketErr.code = error.code || error.statusCode;
        throw bucketErr;
      }
      checkError(error);
    }

    const { data } = supabase.storage
      .from('property-images')
      .getPublicUrl(filePath);

    if (!data?.publicUrl) {
      throw new Error('Image uploaded, but its public URL could not be generated.');
    }

    return data.publicUrl;
  },

  // Sample-data reset is intentionally disabled.
  resetAllData() {
    throw new Error('Reset Sample Data is disabled. No database records were changed.');
  },
};

