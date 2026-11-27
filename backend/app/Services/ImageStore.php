<?php

namespace App\Services;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/** Stores report photos: re-encoded with GD (strips EXIF/GPS), resized, random name. */
class ImageStore
{
    public function storeUpload(UploadedFile $file, string $folder = 'reports'): array
    {
        return $this->storeBytes((string) file_get_contents($file->getRealPath()), $folder);
    }

    /** @return array{path:string, mime:string, size:int} */
    public function storeBytes(string $bytes, string $folder = 'reports'): array
    {
        $image = @imagecreatefromstring($bytes);
        $path = $folder.'/'.now()->format('Y/m').'/'.Str::random(32).'.jpg';

        if ($image === false) {
            abort(422, 'Berkas bukan gambar yang valid.');
        }

        $width = imagesx($image);
        $height = imagesy($image);
        $max = 1600;
        if (max($width, $height) > $max) {
            $ratio = $max / max($width, $height);
            $resized = imagescale($image, (int) round($width * $ratio), (int) round($height * $ratio));
            imagedestroy($image);
            $image = $resized;
        }

        ob_start();
        imagejpeg($image, null, 80);
        $jpeg = (string) ob_get_clean();
        imagedestroy($image);

        Storage::disk('public')->put($path, $jpeg);

        return ['path' => $path, 'mime' => 'image/jpeg', 'size' => strlen($jpeg)];
    }
}
