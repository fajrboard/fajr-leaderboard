# Hardware

Everything runs on one small PC next to the screen. You need four things.

| Part | What to get | Notes |
| --- | --- | --- |
| **Kiosk PC** | Any small 64-bit PC that runs **Ubuntu 24.04 desktop** | 4 GB RAM and 32 GB storage are enough. Used thin clients and mini PCs are ideal. |
| **Screen** | ~24" monitor, mounted in **portrait** (on its side) | Needs a VESA mount or a stand that rotates. HDMI or DisplayPort, 1080p. |
| **QR scanner** | USB **2D** scanner that can read phone screens | "Hands-free" or "presentation" scanners read a card held up in front of them, no trigger needed. |
| **Network** | The masjid's wifi (or a network cable) | Internet is only needed for the clock, new registrations and updates. |

Optional: extra TVs or screens for the [landscape board](admin-guide.md#extra-screens), and a keyboard
and mouse for the first setup (they can be unplugged afterwards).

## Tested setup

This is what the first masjid uses:

| Part | Model |
| --- | --- |
| PC | **Dell Wyse 5070** thin client (Celeron J4105, 4 GB RAM, 32 GB storage, built-in wifi), bought used |
| Screen | 24" monitor in portrait |
| Scanner | **Tera 1200** 2D scanner (wireless with its USB dongle, or the USB cable) |

![Illustration of the setup on a masjid wall](images/kiosk-on-wall-24in.png)

*AI-made illustration of the intended setup, not a photo.*

Other small PCs that should work well (not tested): Lenovo ThinkCentre M720q / M920q Tiny,
Dell OptiPlex 3060 / 5060 / 7060 Micro, HP EliteDesk / ProDesk 600 / 800 G4 Mini.
ARM computers (such as a Raspberry Pi with Ubuntu Desktop) may work but are untested.

## The PC

- **Storage:** an SSD or the PC's built-in flash is fine. The database stays small (a few MB a year).
- **Wifi:** check that the PC has it, or add a USB wifi adapter that works on Linux. A network cable
  is even more reliable if there is a socket near the screen.
- **Power on after a power cut:** in the PC's BIOS/setup screen, set the option usually called
  **AC Recovery**, **Power On after AC loss** or **Restore on AC power loss** to **On**. Then the
  kiosk comes back by itself after a power cut. On the Dell Wyse 5070: restart, press **F2** at the
  Dell logo, **Power Management → AC Recovery → Power On**, Apply, Exit.

## The scanner

The scanner works like a keyboard: it "types" the card's ID (for example `FL-0042`) followed by
Enter. The kiosk page listens for that, so no text box or mouse is needed.

**Test it on any computer first.** Open a text editor (Notepad on Windows, TextEdit on a Mac), click
in it and scan a QR code: a card from a registration email, or any QR code holding text such as
`FL-0006` (free QR generator websites can make one):

| What happens | Meaning |
| --- | --- |
| No light, no beep | Not powered or not connected. Charge it, or plug in its cable or USB dongle. |
| Light and beep, but no text | It reads the code but isn't sending it. Set the connection mode (setting 2 below). |
| Types `FL-0006` but stays on the same line | Turn on the Enter suffix (setting 4). |
| Types `FL-0006` and moves to a new line | Ready to use. |
| Strange characters | Wrong keyboard language (setting 3). |

**Settings**, made by scanning the setup barcodes in the scanner's booklet (each model has its own):

1. **Restore factory defaults**, so you start from a known state.
2. **Connection: USB HID keyboard.** For a wireless scanner, use its **2.4 GHz USB dongle** rather
   than Bluetooth: the dongle reconnects by itself after a restart; Bluetooth sometimes needs pairing
   again, which is awkward on a kiosk with no keyboard. A cable is the most reliable of all.
3. **Keyboard language: US English.**
4. **Suffix: add Enter** (sometimes called CR).
5. **QR Code: enabled** (usually on already).
6. **Auto-sense / presentation / continuous mode**, so it scans when a card is held up.
7. **Same-code delay** of 2–3 seconds, so one card isn't read twice. (The app ignores repeats anyway.)

You can also test with the [demo](../README.md#try-the-demo-windows-mac-or-linux): plug the
scanner into your computer, open http://localhost:8080/kiosk/ and scan a QR code holding one of the
demo IDs, `FL-0001` to `FL-0024`.

## QR cards

The QR code in the registration email works on a phone screen. For kids without phones:

- **Print and laminate:** print the emailed QR code (it is also attached as a picture), cut it to
  card size and laminate it with **matte** pouches. Cheap, and a lost card can be reprinted in minutes.
- **PVC cards from a print shop:** give the shop a list of IDs and names (download the Kids tab of the
  sheet as CSV). Printers call this "variable data". Each card must carry its own kid's QR code.

Either way: make the QR code at least **2 cm wide** with a white border, use a **matte** finish
(glossy surfaces reflect light into the scanner), print the name and ID as text too, and test one
sample card with your scanner before ordering a batch. The QR code holds only the ID, for example
`FL-0042`, so any QR generator gives the same result.
