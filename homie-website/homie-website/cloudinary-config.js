// File sharing uses Cloudinary (free, no credit card required) instead of
// Firebase Storage, since Firebase Storage now requires a linked billing
// account even for free usage.
//
// 1. Go to https://cloudinary.com/users/register/free and sign up (free, no card).
// 2. On your Cloudinary dashboard, copy your "Cloud name" (shown near the top).
// 3. Go to Settings (gear icon) > Upload > scroll to "Upload presets" > Add upload preset.
// 4. Set "Signing Mode" to "Unsigned", give it any name, and Save.
// 5. Paste your cloud name and preset name below.

const CLOUDINARY_CLOUD_NAME = "YOUR_CLOUD_NAME";
const CLOUDINARY_UPLOAD_PRESET = "YOUR_UPLOAD_PRESET";
