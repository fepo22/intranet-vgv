<?php
declare(strict_types=1);

namespace Vgv\Intranet\Services;

final class OnwayClient
{
    private ?array $token = null;
    private ?array $session = null;
    private array $config;

    public function __construct(private OnwayGate $gate)
    {
        $missing = [];
        foreach (['ONWAY_CLIENT_ID','ONWAY_CLIENT_SECRET','ONWAY_USERNAME','ONWAY_PASSWORD'] as $name) {
            if (!envValue($name)) $missing[] = $name;
        }
        $api = rtrim((string)envValue('ONWAY_API_URL', 'https://customer-api.location-world.com'), '/');
        $subdomain = (string)envValue('ONWAY_SUBDOMAIN', 'entelfleet');
        $domain = (string)envValue('ONWAY_DOMAIN', 'fleet');
        $this->config = [
            'missing'=>$missing,
            'clientId'=>(string)envValue('ONWAY_CLIENT_ID',''),
            'clientSecret'=>(string)envValue('ONWAY_CLIENT_SECRET',''),
            'username'=>(string)envValue('ONWAY_USERNAME',''),
            'password'=>(string)envValue('ONWAY_PASSWORD',''),
            'authUrl'=>(string)envValue('ONWAY_AUTH_URL','https://location-world.auth0.com/oauth/token'),
            'audience'=>(string)envValue('ONWAY_AUDIENCE','https://customer-api.location-world.com'),
            'baseUrl'=>"{$api}/v1/" . rawurlencode($domain) . '/' . rawurlencode($subdomain),
            'cache'=>(string)(envValue('ONWAY_TOKEN_CACHE_PATH') ?: dirname(__DIR__, 2) . '/storage/onway-token.json'),
            'caBundle'=>(string)envValue('ONWAY_CA_BUNDLE',''),
        ];
    }

    public function ensureConfigured(): void
    {
        if (envValue('ONWAY_ENABLED') !== '1') {
            throw new OnwayError('La integración Onway está desactivada en el servidor.', 503);
        }
        if ($this->config['missing']) {
            throw new OnwayError(
                'Integración GPS no configurada. Faltan variables de entorno: ' . implode(', ', $this->config['missing']) . '.',
                503
            );
        }
    }

    public function status(): array
    {
        $session = $this->getSession();
        return [
            'configured'=>true,
            'sessionCreatedAt'=>$session['createdAt'],
            'tokenExpiresAt'=>$this->token ? gmdate('Y-m-d\TH:i:s\Z', (int)$this->token['expiresAt']) : null,
            'scope'=>$this->token['scope'] ?? '',
        ];
    }

    private function rawRequest(string $method, string $url, array $headers = [], ?array $body = null): array
    {
        return $this->gate->send(fn() => $this->sendHttp($method, $url, $headers, $body));
    }

    private function sendHttp(string $method, string $url, array $headers, ?array $body): array
    {
        $ch = curl_init($url);
        $retryAfter = null;
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER=>true,
            CURLOPT_CUSTOMREQUEST=>$method,
            CURLOPT_HTTPHEADER=>$headers,
            CURLOPT_TIMEOUT=>10,
            CURLOPT_CONNECTTIMEOUT=>5,
            CURLOPT_HEADERFUNCTION=>static function ($handle, string $line) use (&$retryAfter): int {
                if (stripos($line, 'Retry-After:') === 0) $retryAfter = trim(substr($line, 12));
                return strlen($line);
            },
        ]);
        if ($this->config['caBundle'] !== '' && is_file($this->config['caBundle'])) {
            curl_setopt($ch, CURLOPT_CAINFO, $this->config['caBundle']);
        }
        if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body));
        $text = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $error = curl_error($ch);
        curl_close($ch);
        if ($text === false || $error) throw new OnwayError('No se pudo conectar con Onway.', 503);
        $json = $text !== '' ? json_decode($text, true) : null;
        return ['status'=>$code, 'body'=>is_array($json) ? $json : null, 'retryAfter'=>$retryAfter];
    }

    private function getToken(): string
    {
        if ($this->token && $this->token['expiresAt'] > time()) return $this->token['value'];
        $cache = $this->config['cache'];
        if (is_file($cache)) {
            $contents = file_get_contents($cache);
            if ($contents === false) throw new OnwayError('No se pudo leer la caché privada del token Onway.', 503);
            $cached = json_decode($contents, true);
            if (is_string($cached['value'] ?? null) && $cached['value'] !== '' && (int)($cached['expiresAt'] ?? 0) > time()) {
                $this->token = ['value'=>(string)$cached['value'],'expiresAt'=>(int)$cached['expiresAt'],'scope'=>(string)($cached['scope'] ?? '')];
                return $this->token['value'];
            }
        }
        $dir = dirname($cache);
        if ((!is_dir($dir) && !mkdir($dir, 0700, true)) || !is_writable($dir) || (is_file($cache) && !is_writable($cache))) {
            throw new OnwayError('La caché privada del token Onway no permite escritura.', 503);
        }
        $response = $this->rawRequest('POST', $this->config['authUrl'], ['Content-Type: application/json'], [
            'client_id'=>$this->config['clientId'],
            'client_secret'=>$this->config['clientSecret'],
            'audience'=>$this->config['audience'],
            'grant_type'=>'client_credentials',
        ]);
        if ($response['status'] < 200 || $response['status'] >= 300) {
            throw new OnwayError($response['status'] === 401 || $response['status'] === 403
                ? 'Auth0 rechazó client_id/client_secret de Onway.'
                : 'No se pudo obtener el token de Onway.', 502, $response['status']);
        }
        $access = (string)($response['body']['access_token'] ?? '');
        if ($access === '') throw new OnwayError('Auth0 no entregó un token de acceso para Onway.', 502);
        $expiresIn = (int)($response['body']['expires_in'] ?? 0);
        if ($expiresIn <= 0) throw new OnwayError('Onway no indicó una vigencia válida para el token.', 502);
        $this->token = ['value'=>$access,'expiresAt'=>time()+$expiresIn,'scope'=>(string)($response['body']['scope'] ?? '')];
        $previousMask = umask(0077);
        try {
            if (file_put_contents($cache, json_encode($this->token, JSON_THROW_ON_ERROR), LOCK_EX) === false
                || !chmod($cache, 0600)) {
                throw new OnwayError('No se pudo guardar la caché privada del token Onway.', 503);
            }
        } finally {
            umask($previousMask);
        }
        return $access;
    }

    private function getSession(): array
    {
        $this->ensureConfigured();
        if ($this->session) return $this->session;
        $response = $this->rawRequest(
            'POST',
            $this->config['baseUrl'] . '/sessions',
            ['Authorization: Bearer ' . $this->getToken(), 'Content-Type: application/json', 'api-version: 1.0'],
            ['username'=>$this->config['username'],'password'=>$this->config['password']]
        );
        if ($response['status'] === 401) throw new OnwayError('Onway rechazó el usuario o la contraseña de la plataforma.', 502, 401);
        if ($response['status'] < 200 || $response['status'] >= 300) throw $this->mapUpstream($response['status']);
        if (empty($response['body']['clientId']) || empty($response['body']['userId'])) {
            throw new OnwayError('Onway no devolvió clientId/userId al crear la sesión.', 502);
        }
        $this->session = [
            'clientId'=>(string)$response['body']['clientId'],
            'userId'=>(string)$response['body']['userId'],
            'createdAt'=>gmdate('Y-m-d\TH:i:s\Z'),
        ];
        return $this->session;
    }

    private function request(string $method, string $path, array $query = [], ?array $body = null): mixed
    {
        $this->ensureConfigured();
        $url = $this->config['baseUrl'] . $path;
        if ($query) $url .= '?' . http_build_query($query);
        $headers = ['Authorization: Bearer ' . $this->getToken(), 'api-version: 1.0'];
        if ($body !== null) $headers[] = 'Content-Type: application/json';
        $response = $this->rawRequest($method, $url, $headers, $body);
        if ($response['status'] < 200 || $response['status'] >= 300) {
            throw $this->mapUpstream($response['status']);
        }
        return $response['body'];
    }

    private function mapUpstream(int $status): OnwayError
    {
        $messages = [
            400=>'Onway rechazó la consulta por parámetros inválidos.',
            401=>'Onway denegó el acceso: credenciales vencidas o el usuario no tiene permiso.',
            403=>'El token de Onway no tiene el scope requerido.',
            404=>'Onway no encontró la ruta o el recurso solicitado.',
            409=>'Onway no pudo descifrar un identificador; se requiere una nueva sesión.',
            429=>'Se superó el límite de solicitudes de Onway.',
            500=>'Onway informó un error interno.',
            503=>'Onway no está disponible temporalmente.',
            504=>'Onway no respondió a tiempo.',
        ];
        $local = $status === 400 || $status === 404 ? $status : ($status === 429 ? 429 : ($status >= 500 ? 503 : 502));
        return new OnwayError($messages[$status] ?? "Onway respondió con el código {$status}.", $local, $status);
    }

    public function getClient(): mixed
    {
        $session = $this->getSession();
        return $this->request('GET', '/clients/' . rawurlencode($session['clientId']));
    }

    public function listAutomotors(array $query): mixed
    {
        $session = $this->getSession();
        return $this->request('GET', '/clients/' . rawurlencode($session['clientId']) . '/automotors', ['userId'=>$session['userId']] + $query);
    }

    public function searchAutomotors(array $body): mixed
    {
        $session = $this->getSession();
        return $this->request('POST', '/clients/' . rawurlencode($session['clientId']) . '/automotors', [], ['userId'=>$session['userId']] + $body);
    }

    public function getAutomotor(string $id): mixed
    {
        $session = $this->getSession();
        return $this->request('GET', '/clients/' . rawurlencode($session['clientId']) . '/automotors/' . rawurlencode($id));
    }

    public function getDrivingScore(string $id, array $query): mixed
    {
        $session = $this->getSession();
        return $this->request('GET', '/clients/' . rawurlencode($session['clientId']) . '/automotors/' . rawurlencode($id) . '/driving-score', $query);
    }

    public function listDevices(array $query): mixed
    {
        $session = $this->getSession();
        return $this->request('GET', '/users/' . rawurlencode($session['userId']) . '/devices', $query);
    }

    public function getDevice(string $id): mixed
    {
        $session = $this->getSession();
        return $this->request('GET', '/users/' . rawurlencode($session['userId']) . '/devices/' . rawurlencode($id));
    }

    public function getLastLocation(string $id): mixed { return $this->deviceRequest($id, '/last-location'); }
    public function getCurrentOdometer(string $id): mixed { return $this->deviceRequest($id, '/current-odometer'); }
    public function getHistory(string $id, array $query): mixed { return $this->deviceRequest($id, '/history', $query); }
    public function getAlerts(string $id, array $query): mixed { return $this->deviceRequest($id, '/alerts', $query); }
    public function getTrips(string $id, array $query): mixed { return $this->deviceRequest($id, '/trips', $query); }

    public function getTrip(string $id, string $tripKey): mixed
    {
        $session = $this->getSession();
        return $this->request('GET', '/users/' . rawurlencode($session['userId']) . '/devices/' . rawurlencode($id) . '/trips/' . rawurlencode($tripKey));
    }

    public function getOperationIndicators(array $ids, array $query): mixed
    {
        $session = $this->getSession();
        return $this->request('POST', '/users/' . rawurlencode($session['userId']) . '/devices/trips/operation-indicators', $query, ['deviceIds'=>$ids]);
    }

    public function listGpsUnits(array $query): mixed
    {
        $session = $this->getSession();
        return $this->request('GET', '/users/' . rawurlencode($session['userId']) . '/gps-units', $query);
    }

    private function deviceRequest(string $id, string $suffix, array $query = []): mixed
    {
        $session = $this->getSession();
        return $this->request('GET', '/users/' . rawurlencode($session['userId']) . '/devices/' . rawurlencode($id) . $suffix, $query);
    }
}
