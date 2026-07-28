using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;

internal static class IconBuilder
{
    private static void DrawCurve(
        Graphics graphics,
        Color color,
        float width,
        PointF start,
        PointF control1,
        PointF control2,
        PointF end
    )
    {
        using (var pen = new Pen(color, width))
        {
            pen.StartCap = LineCap.Round;
            pen.EndCap = LineCap.Round;
            graphics.DrawBezier(pen, start, control1, control2, end);
        }
    }

    private static int Main(string[] args)
    {
        if (args.Length != 2) return 2;
        using (var bitmap = new Bitmap(256, 256, PixelFormat.Format32bppArgb))
        using (var graphics = Graphics.FromImage(bitmap))
        {
            graphics.SmoothingMode = SmoothingMode.AntiAlias;
            graphics.CompositingQuality = CompositingQuality.HighQuality;
            graphics.Clear(Color.Transparent);

            DrawCurve(
                graphics,
                Color.FromArgb(35, 240, 118, 35),
                13,
                new PointF(25, 137),
                new PointF(75, 118),
                new PointF(181, 118),
                new PointF(231, 137)
            );
            DrawCurve(
                graphics,
                Color.FromArgb(225, 255, 173, 79),
                4,
                new PointF(26, 136),
                new PointF(78, 126),
                new PointF(178, 126),
                new PointF(230, 136)
            );
            DrawCurve(
                graphics,
                Color.FromArgb(155, 255, 203, 137),
                2.2f,
                new PointF(38, 139),
                new PointF(86, 133),
                new PointF(170, 133),
                new PointF(218, 139)
            );
            DrawCurve(
                graphics,
                Color.FromArgb(150, 255, 171, 83),
                4,
                new PointF(56, 112),
                new PointF(91, 57),
                new PointF(166, 57),
                new PointF(203, 112)
            );

            using (var glow = new PathGradientBrush(new[] {
                new PointF(76, 128),
                new PointF(128, 70),
                new PointF(184, 128),
                new PointF(128, 186)
            }))
            {
                glow.CenterPoint = new PointF(128, 128);
                glow.CenterColor = Color.FromArgb(220, 255, 182, 92);
                glow.SurroundColors = new[] {
                    Color.Transparent,
                    Color.Transparent,
                    Color.Transparent,
                    Color.Transparent
                };
                graphics.FillEllipse(glow, 72, 72, 112, 112);
            }

            using (var core = new SolidBrush(Color.FromArgb(255, 2, 4, 7)))
            {
                graphics.FillEllipse(core, 82, 82, 92, 92);
            }
            using (var ring = new Pen(Color.FromArgb(255, 255, 205, 135), 3.2f))
            {
                graphics.DrawEllipse(ring, 81, 81, 94, 94);
            }
            using (var halo = new Pen(Color.FromArgb(70, 239, 118, 35), 5.5f))
            {
                graphics.DrawEllipse(halo, 77, 77, 102, 102);
            }

            bitmap.Save(args[0], ImageFormat.Png);
            using (var png = new MemoryStream())
            {
                bitmap.Save(png, ImageFormat.Png);
                var payload = png.ToArray();
                using (var file = File.Create(args[1]))
                using (var writer = new BinaryWriter(file))
                {
                    writer.Write((ushort)0);
                    writer.Write((ushort)1);
                    writer.Write((ushort)1);
                    writer.Write((byte)0);
                    writer.Write((byte)0);
                    writer.Write((byte)0);
                    writer.Write((byte)0);
                    writer.Write((ushort)1);
                    writer.Write((ushort)32);
                    writer.Write(payload.Length);
                    writer.Write(22);
                    writer.Write(payload);
                }
            }
        }
        return 0;
    }
}
