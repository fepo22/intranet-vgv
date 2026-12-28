<?php
declare(strict_types=1);

namespace Vgv\Intranet\Services;

use PDO;
use RuntimeException;

final class OnwayGate
{
    private bool $locked = false;
    private bool $sent = false;

    public function __construct(private PDO $db) {}

    public function state(): array
    {
        $state = $this->db->query('SELECT *, FLOOR(UNIX_TIMESTAMP(NOW(3)) * 1000) AS now_ms
            FROM apptms_gps_sync_state WHERE id = 1')->fetch(PDO::FETCH_ASSOC);
        if ($state === false) throw new RuntimeException('Falta el estado de sincronización de Onway.');
        return $state;
    }

    public function synchronized(callable $run): mixed
    {
        $acquired = $this->db->query("SELECT GET_LOCK('vgv_intranet_onway', 0)")->fetchColumn();
        if ((string)$acquired !== '1') {
            if ((string)$acquired !== '0') throw new RuntimeException('No se pudo obtener el bloqueo de Onway.');
            throw new OnwayError('Ya hay una consulta Onway en curso.', 503);
        }
        $this->locked = true;
        $this->sent = false;
        try {
            $result = $run();
            if ($this->sent) {
                $this->db->exec('UPDATE apptms_gps_sync_state SET failures = 0, blocked_until = 0 WHERE id = 1');
            }
            return $result;
        } finally {
            $this->locked = false;
            $this->db->query("SELECT RELEASE_LOCK('vgv_intranet_onway')")->closeCursor();
        }
    }

    public function send(callable $request): array
    {
        if (!$this->locked) throw new RuntimeException('Consulta Onway sin bloqueo compartido.');
        $state = $this->state();
        $now = intdiv((int)$state['now_ms'], 1000);
        if ((int)$state['blocked_until'] > $now) {
            throw new OnwayError('Onway está en pausa para respetar el límite de consultas.', 503);
        }

        $wait = (int)$state['next_request_ms'] - (int)$state['now_ms'];
        if ($wait > 0) usleep($wait * 1000);
        $this->scheduleNextRequest();
        $this->sent = true;
        try {
            $response = $request();
            if (in_array($response['status'], [401, 403, 429, 500, 503, 504], true)) {
                $this->defer((int)$state['failures'], $response['retryAfter'] ?? null, $response['status']);
            }
            return $response;
        } catch (OnwayError $error) {
            $this->defer((int)$state['failures'], null, $error->status);
            throw $error;
        } finally {
            $this->scheduleNextRequest();
        }
    }

    private function scheduleNextRequest(): void
    {
        $this->db->exec('UPDATE apptms_gps_sync_state
            SET next_request_ms = FLOOR(UNIX_TIMESTAMP(NOW(3)) * 1000) + 1100 WHERE id = 1');
    }

    private function defer(int $previousFailures, ?string $retryAfter, int $status): void
    {
        $now = intdiv((int)$this->state()['now_ms'] + 999, 1000);
        $base = in_array($status, [401, 403], true) ? 300 : 60;
        $failures = min(7, $previousFailures + 1);
        $until = max($now + $base * (2 ** ($failures - 1)), self::retryDeadline($retryAfter, $now));
        $stmt = $this->db->prepare('UPDATE apptms_gps_sync_state SET blocked_until = ?, failures = ? WHERE id = 1');
        $stmt->execute([$until, $failures]);
    }

    private static function retryDeadline(?string $header, int $now): int
    {
        $value = trim($header ?? '');
        if (ctype_digit($value)) return $now + min((int)$value, PHP_INT_MAX - $now);
        if ($value === '') return $now;
        $date = \DateTimeImmutable::createFromFormat('D, d M Y H:i:s \G\M\T', $value, new \DateTimeZone('UTC'));
        return $date === false ? $now : $date->getTimestamp();
    }
}
