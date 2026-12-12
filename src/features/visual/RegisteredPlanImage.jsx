import React from 'react';
import { boundedRegisteredImage } from '../../domain/plan-registration-view.js';
import { usePlanImage } from './usePlanImage.js';

export function useRegisteredPlan(floor, enabled = true) {
  const active = enabled && !!floor?.planRegistration;
  const { status, image } = usePlanImage(floor?.background, active);
  const geometry = image ? boundedRegisteredImage(floor, image) : null;
  return {
    geometry,
    image,
    status: !active ? 'none' : geometry ? 'registered' : status === 'pending' ? 'pending' : 'stale',
  };
}

export function RegisteredPlanImage({ floor, frame, registration, legacy = false }) {
  if (registration.geometry && !legacy) {
    const { image, geometry } = registration;
    return (
      <image
        href={floor.background}
        width={image.width}
        height={image.height}
        transform={`matrix(${geometry.svgMatrix.join(' ')})`}
        preserveAspectRatio="none"
        data-plan-registration="registered"
      />
    );
  }
  return (
    <image
      href={floor.background}
      width={frame.w}
      height={frame.h}
      preserveAspectRatio={legacy ? 'none' : 'xMidYMid meet'}
      data-plan-registration="unregistered"
    />
  );
}

export function registrationNotice(status) {
  if (status === 'registered') return 'Gambar selaras 2D menurut tiga pasangan titik.';
  if (status === 'pending') return 'Memeriksa penyelarasan gambar…';
  if (status === 'stale')
    return 'Penyelarasan lama tidak berlaku; gambar ditampilkan tanpa registrasi.';
  return '';
}
