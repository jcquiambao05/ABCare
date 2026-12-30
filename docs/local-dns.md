# Clinic Network Address and HTTPS

Staff open the app at `https://abccare.internal`. The address works inside the clinic network only, and the connection is encrypted.

The server needs Ubuntu 22.04 or 24.04.

## 1. Set up the server

For a new server, run the deployment script and press Enter when it asks for the address:

```bash
sudo bash scripts/deploy-ubuntu-server.sh
```

Before the version for the clinic is in `main`, install the trial branch:

```bash
git clone --branch phase-1-fixes https://github.com/jcquiambao05/ABC-Patient-s-Directory-.git
cd ABC-Patient-s-Directory-
sudo ABCCARE_BRANCH=phase-1-fixes bash scripts/deploy-ubuntu-server.sh
```

For a server that already runs the app through that script, run only this part:

```bash
sudo bash scripts/setup-local-dns.sh
```

The script does the following:

1. Sets up DNS with dnsmasq. `abccare.internal` points to the server, and other names go to public DNS.
2. Creates a clinic certificate and a server certificate, and turns on HTTPS in Nginx.
3. Closes port 3100 to the network, so all users go through HTTPS.
4. Opens DNS and HTTPS in the firewall for the clinic network only.
5. Tests the address and HTTPS.

It can run again at any time. The clinic certificate is kept.

## 2. Set up the router

The menu names depend on the router.

1. Reserve the IP address of the server, so it does not change. The script shows the address.
2. Set the DNS server of the network (DHCP) to the same address. Leave the second DNS server empty. With a second one, some devices do not find the app.
3. Restart the devices, or disconnect and connect them again.

## 3. Trust the certificate on each device

Do this once for each device. Open `http://<IP address of the server>/abccare-ca.crt` to download the certificate. Compare its SHA256 fingerprint with the one that the script shows, then trust it.

| Device | Steps |
|--------|-------|
| Windows | Open the file. Select Install Certificate, Local Machine, Place all certificates in the following store, Trusted Root Certification Authorities |
| Ubuntu | Chrome: Settings, Privacy and security, Security, Manage certificates, then import it as a trusted authority |
| Android | Settings, Security, Encryption and credentials, Install a certificate, CA certificate |
| iPhone and iPad | Open the link in Safari and allow the profile. Install it in Settings, General, VPN and Device Management. Then turn it on in Settings, General, About, Certificate Trust Settings |
| Firefox | Settings, Privacy and Security, Certificates, View Certificates, Authorities, Import. Select Trust this CA to identify websites |

The certificate can sign only `abccare.internal`. It cannot be used to imitate other websites.

## 4. Test

1. On one PC and one phone, open `https://abccare.internal`. The sign in page opens without a warning.
2. Open another website, to check that the internet works.

## Problems

| Problem | Action |
|---------|--------|
| The address is not found | Check that the device uses the server as its DNS server. Turn off Private DNS on Android and Secure DNS in Chrome |
| The browser shows a certificate warning | Trust the certificate on this device, see part 3 |
| No device has internet | The server is off, or its IP address changed. Turn it on, or set the DNS server in the router back to automatic |
| The IP address of the server changed | Reserve it in the router, then run `sudo bash scripts/setup-local-dns.sh` again |

## Undo

1. Set the DNS server in the router back to automatic.
2. Run `sudo bash scripts/setup-local-dns.sh --undo`.
3. Remove the certificate from the devices.

## Limits

* The server must stay on during clinic hours. When it is off, devices that use its DNS cannot open other websites.
* The server certificate is valid for 800 days. The server renews it by itself. The clinic certificate is valid for 10 years.
* Google sign in does not work at this address. Google accepts only public domain names and `localhost`.

## Verification status

Tested on 30 December 2026: certificate renewal and undo in an Ubuntu 24.04 container, and the full deployment script with the firewall and a restart in an Ubuntu 24.04 virtual machine. Ubuntu 22.04, the clinic server, the router and the steps for each device are unverified.
