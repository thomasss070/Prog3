const CLOUD_NAME = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME;
const UPLOAD_PRESET = process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

export async function uploadReceipt(imageUri) {
  if (!imageUri) {
    throw new Error('No se proporcionó ninguna imagen para subir.');
  }

  if (!CLOUD_NAME || !UPLOAD_PRESET) {
    throw new Error(
      'Faltan configurar EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME o EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET en el entorno.'
    );
  }

  const fileResponse = await fetch(imageUri);
  const blob = await fileResponse.blob();

  const formData = new FormData();
  formData.append('file', blob, 'receipt.jpg');
  formData.append('upload_preset', UPLOAD_PRESET);

  const endpoint = `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`;
  const response = await fetch(endpoint, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    let errorDetail = `Error ${response.status} al subir el comprobante a Cloudinary.`;
    try {
      const errorBody = await response.json();
      if (errorBody?.error?.message) {
        errorDetail = errorBody.error.message;
      }
    } catch {
      // Si la respuesta no trae JSON válido, se mantiene el mensaje por defecto
    }
    throw new Error(errorDetail);
  }

  const data = await response.json();

  if (!data?.secure_url) {
    throw new Error('Cloudinary no devolvió una URL segura (secure_url).');
  }

  return data.secure_url;
}