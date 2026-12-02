import { Component, inject } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';

const DASHBOARD_URL =
  '/grafana/d/constrsw-status/status?orgId=1&kiosk&theme=light&refresh=30s';

/** Painel de status (Prometheus + Grafana) aberto pelo item Status do menu. */
@Component({
  selector: 'app-status-page',
  standalone: true,
  templateUrl: './status-page.html',
  styleUrl: './status-page.scss',
})
export class StatusPage {
  readonly dashboardUrl: SafeResourceUrl = inject(DomSanitizer).bypassSecurityTrustResourceUrl(
    DASHBOARD_URL,
  );
}
