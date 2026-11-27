<?php

namespace Database\Seeders\Support;

/**
 * Draws a simple local placeholder "photo" with GD so the seed never downloads
 * images. Each asset type gets its own colour and pictogram.
 */
class PlaceholderImage
{
    private const PALETTE = [
        'ac' => [[214, 231, 240], [42, 120, 214]],
        'projector' => [[232, 229, 247], [98, 80, 214]],
        'wifi' => [[226, 240, 233], [15, 125, 87]],
        'lamp' => [[253, 241, 199], [138, 90, 0]],
        'toilet' => [[225, 238, 245], [31, 95, 174]],
        'chair' => [[239, 232, 217], [72, 89, 85]],
        'trash' => [[236, 235, 222], [102, 115, 110]],
        'building' => [[239, 232, 217], [184, 70, 26]],
        'proof' => [[225, 243, 234], [15, 125, 87]],
        'doc' => [[244, 239, 228], [22, 48, 43]],
    ];

    public static function make(string $type, string $label = ''): string
    {
        [$bg, $fg] = self::PALETTE[$type] ?? self::PALETTE['building'];
        $w = 960;
        $h = 720;
        $img = imagecreatetruecolor($w, $h);
        imageantialias($img, true);
        $bgc = imagecolorallocate($img, ...$bg);
        $fgc = imagecolorallocate($img, ...$fg);
        $soft = imagecolorallocatealpha($img, $fg[0], $fg[1], $fg[2], 100);
        $ink = imagecolorallocate($img, 22, 48, 43);
        imagefilledrectangle($img, 0, 0, $w, $h, $bgc);

        // Soft diagonal texture so it reads as a photo placeholder, not a flat block.
        for ($i = -$h; $i < $w; $i += 28) {
            imageline($img, $i, 0, $i + $h, $h, $soft);
        }

        imagesetthickness($img, 14);
        $cx = (int) ($w / 2);
        $cy = (int) ($h / 2) - 30;
        switch ($type) {
            case 'ac':
                imagerectangle($img, $cx - 230, $cy - 80, $cx + 230, $cy + 60, $fgc);
                imageline($img, $cx - 190, $cy + 20, $cx + 190, $cy + 20, $fgc);
                for ($d = -120; $d <= 120; $d += 60) {
                    imageline($img, $cx + $d, $cy + 90, $cx + $d - 10, $cy + 150, $fgc);
                }
                break;
            case 'projector':
                imagerectangle($img, $cx - 200, $cy - 60, $cx + 160, $cy + 80, $fgc);
                imageellipse($img, $cx + 70, $cy + 10, 110, 110, $fgc);
                imageline($img, $cx + 160, $cy, $cx + 260, $cy - 70, $fgc);
                break;
            case 'wifi':
                foreach ([280, 190, 100] as $r) {
                    imagearc($img, $cx, $cy + 110, $r * 2, $r * 2, 220, 320, $fgc);
                }
                imagefilledellipse($img, $cx, $cy + 110, 40, 40, $fgc);
                break;
            case 'lamp':
                imageellipse($img, $cx, $cy - 20, 220, 220, $fgc);
                imagerectangle($img, $cx - 50, $cy + 90, $cx + 50, $cy + 150, $fgc);
                break;
            case 'toilet':
                imagerectangle($img, $cx - 140, $cy - 150, $cx + 140, $cy - 40, $fgc);
                imageellipse($img, $cx, $cy + 40, 340, 180, $fgc);
                imageline($img, $cx - 90, $cy + 130, $cx + 90, $cy + 130, $fgc);
                break;
            case 'proof':
                imageellipse($img, $cx, $cy, 300, 300, $fgc);
                imageline($img, $cx - 80, $cy, $cx - 20, $cy + 60, $fgc);
                imageline($img, $cx - 20, $cy + 60, $cx + 90, $cy - 60, $fgc);
                break;
            default:
                imagerectangle($img, $cx - 180, $cy - 140, $cx + 180, $cy + 140, $fgc);
                imageline($img, $cx - 180, $cy, $cx + 180, $cy, $fgc);
                imageline($img, $cx, $cy - 140, $cx, $cy + 140, $fgc);
        }

        $caption = strtoupper(substr($label, 0, 40));
        if ($caption !== '') {
            imagefilledrectangle($img, 0, $h - 90, $w, $h, $ink);
            $white = imagecolorallocate($img, 255, 253, 248);
            $x = (int) (($w - strlen($caption) * imagefontwidth(5) * 2) / 2);
            // Scale built-in font 2x by drawing to a temp image.
            $tw = strlen($caption) * imagefontwidth(5);
            $th = imagefontheight(5);
            $tmp = imagecreatetruecolor($tw, $th);
            imagefilledrectangle($tmp, 0, 0, $tw, $th, imagecolorallocate($tmp, 22, 48, 43));
            imagestring($tmp, 5, 0, 0, $caption, imagecolorallocate($tmp, 255, 253, 248));
            imagecopyresampled($img, $tmp, max(10, $x), $h - 62, 0, 0, $tw * 2, $th * 2, $tw, $th);
            imagedestroy($tmp);
            unset($white);
        }

        ob_start();
        imagejpeg($img, null, 82);
        $bytes = (string) ob_get_clean();
        imagedestroy($img);

        return $bytes;
    }
}
