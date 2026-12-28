<?php
declare(strict_types=1);

namespace Vgv\Intranet\Services;

final class OnwayError extends \RuntimeException
{
    public function __construct(string $message, public int $status = 502, public ?int $upstreamStatus = null)
    {
        parent::__construct($message);
    }
}
