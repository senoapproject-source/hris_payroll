"use client";

import { useEffect, useState } from "react";

export interface WilayahValue {
  provinceCode: string;
  province: string;
  cityCode: string;
  city: string;
  districtCode: string;
  district: string;
  villageCode: string;
  village: string;
  postalCode: string;
}

interface WilayahOption {
  code: string;
  name: string;
}

interface WilayahSelectorProps {
  value: WilayahValue;
  onChange: (patch: Partial<WilayahValue>) => void;
  disabled?: boolean;
}

export function WilayahSelector({
  value,
  onChange,
  disabled = false,
}: WilayahSelectorProps) {
  const [provinces, setProvinces] = useState<WilayahOption[]>([]);
  const [regencies, setRegencies] = useState<WilayahOption[]>([]);
  const [districts, setDistricts] = useState<WilayahOption[]>([]);
  const [villages, setVillages] = useState<WilayahOption[]>([]);

  const [loadingProv, setLoadingProv] = useState(false);
  const [loadingReg, setLoadingReg] = useState(false);
  const [loadingDist, setLoadingDist] = useState(false);
  const [loadingVill, setLoadingVill] = useState(false);
  const [loadingPostal, setLoadingPostal] = useState(false);
  const [postalOptions, setPostalOptions] = useState<string[]>([]);

  // Load provinsi saat mount
  useEffect(() => {
    let active = true;
    setLoadingProv(true);
    fetch("/api/wilayah?level=provinces")
      .then((r) => r.json())
      .then((res) => {
        if (active && Array.isArray(res.data)) setProvinces(res.data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingProv(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Load kota/kabupaten saat provinceCode berubah
  useEffect(() => {
    if (!value.provinceCode) {
      setRegencies([]);
      return;
    }
    let active = true;
    setLoadingReg(true);
    fetch(
      `/api/wilayah?level=regencies&parent=${encodeURIComponent(value.provinceCode)}`
    )
      .then((r) => r.json())
      .then((res) => {
        if (active && Array.isArray(res.data)) setRegencies(res.data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingReg(false);
      });
    return () => {
      active = false;
    };
  }, [value.provinceCode]);

  // Load kecamatan saat cityCode berubah
  useEffect(() => {
    if (!value.cityCode) {
      setDistricts([]);
      return;
    }
    let active = true;
    setLoadingDist(true);
    fetch(
      `/api/wilayah?level=districts&parent=${encodeURIComponent(value.cityCode)}`
    )
      .then((r) => r.json())
      .then((res) => {
        if (active && Array.isArray(res.data)) setDistricts(res.data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingDist(false);
      });
    return () => {
      active = false;
    };
  }, [value.cityCode]);

  // Load kelurahan/desa saat districtCode berubah
  useEffect(() => {
    if (!value.districtCode) {
      setVillages([]);
      return;
    }
    let active = true;
    setLoadingVill(true);
    fetch(
      `/api/wilayah?level=villages&parent=${encodeURIComponent(value.districtCode)}`
    )
      .then((r) => r.json())
      .then((res) => {
        if (active && Array.isArray(res.data)) setVillages(res.data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingVill(false);
      });
    return () => {
      active = false;
    };
  }, [value.districtCode]);

  function handleProvinceChange(code: string) {
    const found = provinces.find((p) => p.code === code);
    setPostalOptions([]);
    onChange({
      provinceCode: code,
      province: found?.name || "",
      cityCode: "",
      city: "",
      districtCode: "",
      district: "",
      villageCode: "",
      village: "",
      postalCode: "",
    });
  }

  function handleCityChange(code: string) {
    const found = regencies.find((r) => r.code === code);
    setPostalOptions([]);
    onChange({
      cityCode: code,
      city: found?.name || "",
      districtCode: "",
      district: "",
      villageCode: "",
      village: "",
      postalCode: "",
    });
  }

  function handleDistrictChange(code: string) {
    const found = districts.find((d) => d.code === code);
    setPostalOptions([]);
    onChange({
      districtCode: code,
      district: found?.name || "",
      villageCode: "",
      village: "",
      postalCode: "",
    });
  }

  function handleVillageChange(code: string) {
    const found = villages.find((v) => v.code === code);
    const villageName = found?.name || "";
    setPostalOptions([]);
    onChange({
      villageCode: code,
      village: villageName,
    });

    if (villageName) {
      setLoadingPostal(true);
      fetch(
        `/api/wilayah?level=postal&village=${encodeURIComponent(villageName)}&district=${encodeURIComponent(value.district)}`
      )
        .then((r) => r.json())
        .then((res) => {
          const codes: string[] = Array.isArray(res.data) ? res.data : [];
          setPostalOptions(codes);
          if (codes.length > 0) {
            onChange({ postalCode: codes[0] });
          }
        })
        .catch(() => {})
        .finally(() => setLoadingPostal(false));
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-medium text-zinc-700">
            Provinsi *
          </label>
          <select
            required
            disabled={disabled || loadingProv}
            value={value.provinceCode}
            onChange={(e) => handleProvinceChange(e.target.value)}
            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none disabled:bg-zinc-50"
          >
            <option value="">
              {loadingProv ? "Memuat provinsi..." : "-- Pilih Provinsi --"}
            </option>
            {provinces.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-700">
            Kota / Kabupaten *
          </label>
          <select
            required
            disabled={disabled || !value.provinceCode || loadingReg}
            value={value.cityCode}
            onChange={(e) => handleCityChange(e.target.value)}
            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none disabled:bg-zinc-50"
          >
            <option value="">
              {!value.provinceCode
                ? "Pilih provinsi dulu"
                : loadingReg
                ? "Memuat kota/kabupaten..."
                : "-- Pilih Kota / Kabupaten --"}
            </option>
            {regencies.map((r) => (
              <option key={r.code} value={r.code}>
                {r.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <label className="block text-xs font-medium text-zinc-700">
            Kecamatan *
          </label>
          <select
            required
            disabled={disabled || !value.cityCode || loadingDist}
            value={value.districtCode}
            onChange={(e) => handleDistrictChange(e.target.value)}
            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none disabled:bg-zinc-50"
          >
            <option value="">
              {!value.cityCode
                ? "Pilih kota/kab dulu"
                : loadingDist
                ? "Memuat kecamatan..."
                : "-- Pilih Kecamatan --"}
            </option>
            {districts.map((d) => (
              <option key={d.code} value={d.code}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-700">
            Kelurahan / Desa *
          </label>
          <select
            required
            disabled={disabled || !value.districtCode || loadingVill}
            value={value.villageCode}
            onChange={(e) => handleVillageChange(e.target.value)}
            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none disabled:bg-zinc-50"
          >
            <option value="">
              {!value.districtCode
                ? "Pilih kecamatan dulu"
                : loadingVill
                ? "Memuat kelurahan..."
                : "-- Pilih Kelurahan / Desa --"}
            </option>
            {villages.map((v) => (
              <option key={v.code} value={v.code}>
                {v.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-700">
            Kode Pos (5 digit) *
          </label>
          <input
            type="text"
            inputMode="numeric"
            required
            maxLength={5}
            disabled={disabled}
            value={value.postalCode}
            onChange={(e) =>
              onChange({
                postalCode: e.target.value.replace(/\D/g, "").slice(0, 5),
              })
            }
            placeholder={loadingPostal ? "Mencari..." : "12820"}
            className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-zinc-900 focus:outline-none disabled:bg-zinc-50"
          />
          {postalOptions.length > 1 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {postalOptions.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onChange({ postalCode: c })}
                  className={`rounded px-1.5 py-0.5 font-mono text-[11px] transition ${
                    value.postalCode === c
                      ? "bg-zinc-900 text-white"
                      : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
