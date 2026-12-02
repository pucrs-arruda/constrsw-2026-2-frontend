import { TestBed } from '@angular/core/testing';
import { StatusPage } from './status-page';

describe('StatusPage', () => {
  it('embute o dashboard Grafana alimentado pelo Prometheus', () => {
    const fixture = TestBed.createComponent(StatusPage);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const iframe = el.querySelector('iframe');

    expect(el.querySelector('h1')?.textContent).toContain('Status');
    expect(iframe?.getAttribute('title')).toBe('Painel de status da solução');
    expect(iframe?.getAttribute('src')).toContain('/grafana/d/constrsw-status/');
    expect(iframe?.getAttribute('src')).toContain('kiosk');
  });
});
