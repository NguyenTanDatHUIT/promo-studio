/** Preset VieNeu-TTS v3 Turbo voices (name = voice ID sent to the local server). */
export const VIENEU_VOICES: ReadonlyArray<{
  id: string;
  gender: 'male' | 'female';
  region: 'Bắc' | 'Trung' | 'Nam';
}> = [
  { id: 'Hải Đăng', gender: 'male', region: 'Bắc' },
  { id: 'Minh Đức', gender: 'male', region: 'Bắc' },
  { id: 'Phạm Tuyên', gender: 'male', region: 'Bắc' },
  { id: 'Thiện Minh', gender: 'male', region: 'Bắc' },
  { id: 'Quang Sơn', gender: 'male', region: 'Trung' },
  { id: 'Thái Sơn', gender: 'male', region: 'Nam' },
  { id: 'Minh Triết', gender: 'male', region: 'Nam' },
  { id: 'Trúc Ly', gender: 'female', region: 'Bắc' },
  { id: 'Mai Anh', gender: 'female', region: 'Bắc' },
  { id: 'Ngọc Huyền', gender: 'female', region: 'Bắc' },
  { id: 'Thùy Dung', gender: 'female', region: 'Nam' },
  { id: 'Ngọc Trân', gender: 'female', region: 'Trung' },
];
